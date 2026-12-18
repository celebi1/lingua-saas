using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Hubs;
using Lingua.Api.Modules.Academic;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Communication;

public class ChatService(AppDbContext db, ITenantContext tenant, ClassAccess classes, IHubContext<ClassChatHub> hub)
{
    public static string Group(Guid classId) => $"class-{classId:N}";

    // ---------------- access rules ----------------

    /// <summary>
    /// Read access: Director (every class of own tenant), class Teacher, enrolled Student, Parent of an enrolled student.
    /// Tenant isolation is guaranteed by the global query filter on classes.
    /// </summary>
    public async Task<SchoolClass> RequireReadAsync(Guid classId)
    {
        var cls = await classes.GetClassAsync(classId);
        var me = tenant.RequireUserId();
        var ok = tenant.Role switch
        {
            Roles.Director => true,
            Roles.Teacher => cls.TeacherId == me,
            Roles.Student => await db.ClassStudents.AnyAsync(x => x.ClassId == classId && x.StudentId == me),
            Roles.Parent => await db.ClassStudents.AnyAsync(cs => cs.ClassId == classId &&
                db.ParentStudents.Any(p => p.ParentUserId == me && p.StudentUserId == cs.StudentId)),
            _ => false
        };
        return ok ? cls : throw AppException.Forbidden("Bu sınıf sohbetine erişiminiz yok.");
    }

    private static bool IsStaff(string? role) => role is Roles.Director or Roles.Teacher;

    /// <summary>Server-side write rules: announcement mode + quiet hours apply to students and parents only.</summary>
    private static string? WriteBlockReason(string? role, ClassChatSettings s, DateTime nowUtc)
    {
        if (IsStaff(role)) return null;
        if (s.AnnouncementOnly) return "Bu sohbet yalnızca duyuru modunda; sadece öğretmen ve müdür yazabilir.";
        if (InQuietHours(s, TimeOnly.FromDateTime(nowUtc))) return "Sessiz saatlerde mesaj gönderemezsiniz.";
        return null;
    }

    public static bool InQuietHours(ClassChatSettings s, TimeOnly now)
    {
        if (s.QuietHoursStart is not { } start || s.QuietHoursEnd is not { } end || start == end) return false;
        return start < end ? now >= start && now < end : now >= start || now < end;
    }

    // ---------------- settings ----------------

    public async Task<ClassChatSettings> GetOrCreateSettingsAsync(Guid classId)
    {
        var s = await db.ClassChatSettings.FirstOrDefaultAsync(x => x.ClassId == classId);
        if (s is not null) return s;
        s = new ClassChatSettings { ClassId = classId };
        db.ClassChatSettings.Add(s);
        await db.SaveChangesAsync();
        return s;
    }

    public async Task<ChatSettingsDto> UpdateSettingsAsync(Guid classId, UpdateChatSettingsDto dto)
    {
        await classes.RequireManageAsync(classId);   // Director or the class teacher
        var start = ParseTime(dto.QuietHoursStart);
        var end = ParseTime(dto.QuietHoursEnd);
        if ((start is null) != (end is null)) throw AppException.BadRequest("Sessiz saat başlangıç ve bitişi birlikte verilmelidir.");
        if (start is not null && start == end) throw AppException.BadRequest("Sessiz saat başlangıç ve bitişi aynı olamaz.");

        var s = await GetOrCreateSettingsAsync(classId);
        s.AnnouncementOnly = dto.AnnouncementOnly;
        s.QuietHoursStart = start; s.QuietHoursEnd = end;
        await db.SaveChangesAsync();
        var result = ToDto(s);
        await hub.Clients.Group(Group(classId)).SendAsync("SettingsChanged", result);
        return result;
    }

    // ---------------- rooms & messages ----------------

    public async Task<List<ChatRoomDto>> ListRoomsAsync()
    {
        var me = tenant.RequireUserId();
        var q = db.Classes.AsQueryable();
        switch (tenant.Role)
        {
            case Roles.Director: break;   // all classes of own tenant
            case Roles.Teacher: q = q.Where(c => c.TeacherId == me); break;
            case Roles.Student: q = q.Where(c => db.ClassStudents.Any(s => s.ClassId == c.Id && s.StudentId == me)); break;
            case Roles.Parent:
                q = q.Where(c => db.ClassStudents.Any(s => s.ClassId == c.Id &&
                    db.ParentStudents.Any(p => p.ParentUserId == me && p.StudentUserId == s.StudentId)));
                break;
            default: throw AppException.Forbidden();
        }
        var list = await q.OrderBy(c => c.Name).Select(c => new { c.Id, c.Name }).ToListAsync();
        var ids = list.Select(c => c.Id).ToList();

        var settings = await db.ClassChatSettings.Where(s => ids.Contains(s.ClassId)).ToDictionaryAsync(s => s.ClassId);
        var last = await db.ChatMessages.Where(m => ids.Contains(m.ClassId))
            .GroupBy(m => m.ClassId).Select(g => g.OrderByDescending(x => x.CreatedAtUtc).First()).ToDictionaryAsync(m => m.ClassId);

        var now = Utc.Now;
        return list.Select(c =>
        {
            var s = settings.GetValueOrDefault(c.Id) ?? new ClassChatSettings { ClassId = c.Id };   // not created yet → defaults
            last.TryGetValue(c.Id, out var m);
            var preview = m is null || m.DeletedAtUtc is not null ? null : m.Body.Length > 80 ? m.Body[..80] + "…" : m.Body;
            return new ChatRoomDto(c.Id, c.Name, ToDto(s), WriteBlockReason(tenant.Role, s, now) is null, m?.CreatedAtUtc, preview);
        }).ToList();
    }

    public async Task<List<ChatMessageDto>> GetMessagesAsync(Guid classId, DateTime? beforeUtc, int limit)
    {
        await RequireReadAsync(classId);
        limit = Math.Clamp(limit, 1, 100);
        var q = db.ChatMessages.Where(m => m.ClassId == classId);
        if (beforeUtc is { } b) q = q.Where(m => m.CreatedAtUtc < b);
        var rows = await (from m in q.OrderByDescending(m => m.CreatedAtUtc).Take(limit)
                          join u in db.Users on m.SenderId equals u.Id
                          select new { m, u.FullName }).ToListAsync();
        var canSeeDeleted = IsStaff(tenant.Role);
        return rows.OrderBy(r => r.m.CreatedAtUtc).Select(r => ToDto(r.m, r.FullName, canSeeDeleted)).ToList();
    }

    /// <summary>Single entry point for REST and SignalR; enforces access, announcement mode and quiet hours server-side, then broadcasts.</summary>
    public async Task<ChatMessageDto> SendAsync(Guid classId, string body)
    {
        await RequireReadAsync(classId);
        body = body?.Trim() ?? "";
        if (body.Length == 0) throw AppException.BadRequest("Mesaj boş olamaz.");
        if (body.Length > 2000) throw AppException.BadRequest("Mesaj en fazla 2000 karakter olabilir.");

        var settings = await GetOrCreateSettingsAsync(classId);
        if (WriteBlockReason(tenant.Role, settings, Utc.Now) is { } reason) throw AppException.Forbidden(reason);

        var me = tenant.RequireUserId();
        var msg = new ChatMessage { ClassId = classId, SenderId = me, SenderRole = tenant.Role!, Body = body };
        db.ChatMessages.Add(msg);
        await db.SaveChangesAsync();

        var name = await db.Users.Where(u => u.Id == me).Select(u => u.FullName).FirstAsync();
        var dto = ToDto(msg, name, true);
        await hub.Clients.Group(Group(classId)).SendAsync("ReceiveMessage", dto);
        return dto;
    }

    /// <summary>Moderation: Director or the class teacher soft-deletes a message.</summary>
    public async Task DeleteMessageAsync(Guid messageId)
    {
        var m = await db.ChatMessages.FirstOrDefaultAsync(x => x.Id == messageId) ?? throw AppException.NotFound("Mesaj");
        await classes.RequireManageAsync(m.ClassId);
        if (m.DeletedAtUtc is not null) return;
        m.DeletedAtUtc = Utc.Now; m.DeletedBy = tenant.RequireUserId();
        await db.SaveChangesAsync();
        await hub.Clients.Group(Group(m.ClassId)).SendAsync("MessageDeleted", new { messageId = m.Id, classId = m.ClassId });
    }

    // ---------------- helpers ----------------

    private static TimeOnly? ParseTime(string? v)
    {
        if (string.IsNullOrWhiteSpace(v)) return null;
        return TimeOnly.TryParseExact(v.Trim(), "HH:mm", out var t) ? t : throw AppException.BadRequest("Saat biçimi HH:mm (UTC) olmalıdır.");
    }

    private static ChatSettingsDto ToDto(ClassChatSettings s) =>
        new(s.ClassId, s.AnnouncementOnly, s.QuietHoursStart?.ToString("HH:mm"), s.QuietHoursEnd?.ToString("HH:mm"));

    private static ChatMessageDto ToDto(ChatMessage m, string name, bool showDeletedBody) =>
        new(m.Id, m.ClassId, m.SenderId, name, m.SenderRole, m.DeletedAtUtc is null ? m.Body : "", m.CreatedAtUtc, m.DeletedAtUtc is not null);
}
