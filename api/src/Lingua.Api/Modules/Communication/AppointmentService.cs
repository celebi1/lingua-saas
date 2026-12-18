using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Jobs;
using Hangfire;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Communication;

public class AppointmentService(AppDbContext db, ITenantContext tenant, IBackgroundJobClient jobs)
{
    private static readonly AppointmentStatus[] Active = [AppointmentStatus.Requested, AppointmentStatus.Approved];

    // ---------------- availability (Teacher / Director) ----------------

    public async Task<int> CreateAvailabilityAsync(CreateAvailabilityDto dto)
    {
        var owner = tenant.RequireUserId();
        var offset = TimeSpan.FromMinutes(dto.UtcOffsetMinutes);
        var step = TimeSpan.FromMinutes(dto.SlotMinutes);
        var now = Utc.Now;

        var candidates = new List<(DateTime Start, DateTime End)>();
        foreach (var w in dto.Windows)
        {
            if (!TimeOnly.TryParseExact(w.Start, "HH:mm", out var ws) || !TimeOnly.TryParseExact(w.End, "HH:mm", out var we) || we <= ws)
                throw AppException.BadRequest("Pencere saatleri HH:mm olmalı ve bitiş başlangıçtan sonra olmalı.");
            var firstDay = dto.FromDate.AddDays(((int)w.Day - (int)dto.FromDate.DayOfWeek + 7) % 7);
            for (var week = 0; week < dto.Weeks; week++)
            {
                var day = firstDay.AddDays(7 * week).ToDateTime(TimeOnly.MinValue);
                for (var t = ws.ToTimeSpan(); t + step <= we.ToTimeSpan(); t += step)
                {
                    // local → UTC
                    var start = DateTime.SpecifyKind(day + t - offset, DateTimeKind.Utc);
                    if (start > now) candidates.Add((start, start + step));
                }
            }
        }
        if (candidates.Count == 0) throw AppException.BadRequest("Oluşturulacak gelecek tarihli slot yok.");

        var min = candidates.Min(c => c.Start); var max = candidates.Max(c => c.End);
        var existing = await db.AvailabilitySlots.Where(s => s.OwnerId == owner && s.StartsAtUtc < max && s.EndsAtUtc > min)
            .Select(s => new { s.StartsAtUtc, s.EndsAtUtc }).ToListAsync();

        var created = 0;
        foreach (var (start, end) in candidates.DistinctBy(c => c.Start).OrderBy(c => c.Start))
        {
            if (existing.Any(e => e.StartsAtUtc < end && e.EndsAtUtc > start)) continue;   // never overlap
            db.AvailabilitySlots.Add(new AvailabilitySlot { OwnerId = owner, StartsAtUtc = start, EndsAtUtc = end, SlotMinutes = dto.SlotMinutes });
            created++;
        }
        await db.SaveChangesAsync();
        return created;
    }

    public async Task<List<SlotDto>> ListMySlotsAsync(DateTime? from, DateTime? to)
    {
        var me = tenant.RequireUserId();
        var f = from ?? Utc.Now; var t = to ?? f.AddDays(60);
        return await SlotsQuery(me, f, t).ToListAsync();
    }

    public async Task DeleteSlotAsync(Guid slotId)
    {
        var me = tenant.RequireUserId();
        var slot = await db.AvailabilitySlots.FirstOrDefaultAsync(s => s.Id == slotId && s.OwnerId == me) ?? throw AppException.NotFound("Slot");
        if (await db.Appointments.AnyAsync(a => a.SlotId == slotId && Active.Contains(a.Status)))
            throw AppException.Conflict("Aktif randevusu olan slot silinemez.");
        db.AvailabilitySlots.Remove(slot);
        await db.SaveChangesAsync();
    }

    // ---------------- parent: discover & request ----------------

    /// <summary>People a parent may book: Directors of the tenant and teachers of the classes their children attend, with open slot counts (sorted by availability).</summary>
    public async Task<List<AppointmentOwnerDto>> ListOwnersForParentAsync()
    {
        var ids = await EligibleOwnerIdsAsync();
        if (ids.Count == 0) return [];
        var now = Utc.Now;
        var until = now.AddDays(60);

        var openCounts = await db.AvailabilitySlots
            .Where(s => ids.Contains(s.OwnerId) && s.StartsAtUtc >= now && s.StartsAtUtc < until
                        && !db.Appointments.Any(a => a.SlotId == s.Id && (a.Status == AppointmentStatus.Requested || a.Status == AppointmentStatus.Approved)))
            .GroupBy(s => s.OwnerId)
            .Select(g => new { OwnerId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.OwnerId, x => x.Count);

        var users = await db.Users.Where(u => ids.Contains(u.Id)).OrderBy(u => u.FullName)
            .Select(u => new { u.Id, u.FullName, u.Role }).ToListAsync();

        return users
            .Select(u => new AppointmentOwnerDto(u.Id, u.FullName, u.Role, openCounts.GetValueOrDefault(u.Id)))
            .OrderByDescending(o => o.AvailableSlotCount > 0)
            .ThenBy(o => o.FullName)
            .ToList();
    }

    public async Task<List<SlotDto>> ListFreeSlotsAsync(Guid ownerId, DateTime? from, DateTime? to)
    {
        if (!(await EligibleOwnerIdsAsync()).Contains(ownerId)) throw AppException.Forbidden("Bu kişiden randevu alamazsınız.");
        var f = from is { } x && x > Utc.Now ? x : Utc.Now;
        var t = to ?? f.AddDays(60);
        return (await SlotsQuery(ownerId, f, t).ToListAsync()).Where(s => !s.IsBooked).ToList();
    }

    public async Task<AppointmentDto> RequestAsync(CreateAppointmentDto dto)
    {
        var parent = tenant.RequireUserId();
        if (!await db.ParentStudents.AnyAsync(p => p.ParentUserId == parent && p.StudentUserId == dto.StudentId))
            throw AppException.Forbidden("Bu öğrenci sizin çocuğunuz değil.");

        var slot = await db.AvailabilitySlots.FirstOrDefaultAsync(s => s.Id == dto.SlotId) ?? throw AppException.NotFound("Slot");
        if (slot.StartsAtUtc <= Utc.Now) throw AppException.Conflict("Geçmiş bir slot için randevu alınamaz.");
        if (!(await EligibleOwnerIdsAsync(dto.StudentId)).Contains(slot.OwnerId))
            throw AppException.Forbidden("Bu kişiden bu öğrenci için randevu alamazsınız.");
        if (await db.Appointments.AnyAsync(a => a.SlotId == slot.Id && Active.Contains(a.Status)))
            throw AppException.Conflict("Bu slot dolu.");

        var a = new Appointment
        {
            SlotId = slot.Id, OwnerId = slot.OwnerId, ParentId = parent, StudentId = dto.StudentId,
            StartsAtUtc = slot.StartsAtUtc, EndsAtUtc = slot.EndsAtUtc, Note = dto.Note
        };
        db.Appointments.Add(a);
        try { await db.SaveChangesAsync(); }   // unique partial index guards against double booking races
        catch (DbUpdateException) { throw AppException.Conflict("Bu slot dolu."); }

        db.AppNotifications.Add(new AppNotification
        {
            UserId = slot.OwnerId, Type = "AppointmentRequested", Title = "Yeni randevu talebi",
            Body = $"{Fmt(slot.StartsAtUtc)} için yeni bir randevu talebi var.", RelatedId = a.Id
        });
        await db.SaveChangesAsync();
        return (await ProjectAsync(db.Appointments.Where(x => x.Id == a.Id))).First();
    }

    // ---------------- decisions ----------------

    public async Task<AppointmentDto> ApproveAsync(Guid id)
    {
        var a = await LoadForDecisionAsync(id);
        if (a.Status != AppointmentStatus.Requested) throw AppException.Conflict("Yalnızca bekleyen talepler onaylanabilir.");
        var now = Utc.Now;
        if (a.StartsAtUtc <= now) throw AppException.Conflict("Başlamış/geçmiş randevu onaylanamaz.");

        a.Status = AppointmentStatus.Approved;
        a.DecidedAtUtc = now; a.DecidedBy = tenant.RequireUserId();
        await db.SaveChangesAsync();

        // Hangfire: confirmation now + reminder 1 hour before the appointment (tenant travels as a job parameter).
        var tenantId = tenant.RequireTenantId();
        var appointmentId = a.Id;
        a.ConfirmationJobId = jobs.Enqueue<AppointmentNotificationJob>(j => j.SendApprovedAsync(tenantId, appointmentId));
        var remindAt = a.StartsAtUtc.AddHours(-1);
        if (remindAt > now)
            a.ReminderJobId = jobs.Schedule<AppointmentNotificationJob>(j => j.SendReminderAsync(tenantId, appointmentId), new DateTimeOffset(remindAt, TimeSpan.Zero));
        await db.SaveChangesAsync();
        return (await ProjectAsync(db.Appointments.Where(x => x.Id == id))).First();
    }

    public async Task<AppointmentDto> RejectAsync(Guid id, DecisionDto dto)
    {
        var a = await LoadForDecisionAsync(id);
        if (a.Status != AppointmentStatus.Requested) throw AppException.Conflict("Yalnızca bekleyen talepler reddedilebilir.");
        a.Status = AppointmentStatus.Rejected; a.ResponseNote = dto.Note;
        a.DecidedAtUtc = Utc.Now; a.DecidedBy = tenant.RequireUserId();
        db.AppNotifications.Add(new AppNotification
        {
            UserId = a.ParentId, Type = "AppointmentRejected", Title = "Randevu talebi reddedildi",
            Body = $"{Fmt(a.StartsAtUtc)} tarihli randevu talebiniz reddedildi." + (string.IsNullOrWhiteSpace(dto.Note) ? "" : $" Not: {dto.Note}"),
            RelatedId = a.Id
        });
        await db.SaveChangesAsync();
        return (await ProjectAsync(db.Appointments.Where(x => x.Id == id))).First();
    }

    /// <summary>Parent or owner/director cancels; scheduled jobs are removed.</summary>
    public async Task<AppointmentDto> CancelAsync(Guid id)
    {
        var me = tenant.RequireUserId();
        var a = await db.Appointments.FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("Randevu");
        if (a.ParentId != me && a.OwnerId != me && !tenant.IsInRole(Roles.Director)) throw AppException.Forbidden();
        if (!Active.Contains(a.Status)) throw AppException.Conflict("Randevu zaten kapalı.");

        a.Status = AppointmentStatus.Cancelled;
        if (a.ConfirmationJobId is not null) jobs.Delete(a.ConfirmationJobId);
        if (a.ReminderJobId is not null) jobs.Delete(a.ReminderJobId);
        var other = me == a.ParentId ? a.OwnerId : a.ParentId;
        db.AppNotifications.Add(new AppNotification
        {
            UserId = other, Type = "AppointmentCancelled", Title = "Randevu iptal edildi",
            Body = $"{Fmt(a.StartsAtUtc)} tarihli randevu iptal edildi.", RelatedId = a.Id
        });
        await db.SaveChangesAsync();
        return (await ProjectAsync(db.Appointments.Where(x => x.Id == id))).First();
    }

    public async Task<List<AppointmentDto>> ListAsync(AppointmentStatus? status)
    {
        var me = tenant.RequireUserId();
        var q = db.Appointments.AsQueryable();
        q = tenant.Role switch
        {
            Roles.Parent => q.Where(a => a.ParentId == me),
            Roles.Teacher => q.Where(a => a.OwnerId == me),
            Roles.Director => q,   // tenant-wide
            _ => throw AppException.Forbidden()
        };
        if (status is { } s) q = q.Where(a => a.Status == s);
        return await ProjectAsync(q.OrderBy(a => a.StartsAtUtc));
    }

    // ---------------- notifications ----------------

    public Task<List<NotificationDto>> MyNotificationsAsync()
    {
        var me = tenant.RequireUserId();
        return db.AppNotifications.Where(n => n.UserId == me).OrderByDescending(n => n.CreatedAtUtc).Take(100)
            .Select(n => new NotificationDto(n.Id, n.Type, n.Title, n.Body, n.RelatedId, n.CreatedAtUtc, n.ReadAtUtc)).ToListAsync();
    }

    public async Task MarkReadAsync(Guid id)
    {
        var me = tenant.RequireUserId();
        var n = await db.AppNotifications.FirstOrDefaultAsync(x => x.Id == id && x.UserId == me) ?? throw AppException.NotFound("Bildirim");
        n.ReadAtUtc ??= Utc.Now;
        await db.SaveChangesAsync();
    }

    public async Task UpsertDeviceTokenAsync(DeviceTokenDto dto)
    {
        if (tenant.TenantId is null) return;
        var me = tenant.RequireUserId();
        var token = dto.Token.Trim();
        var platform = string.IsNullOrWhiteSpace(dto.Platform) ? "android" : dto.Platform.Trim().ToLowerInvariant();
        if (platform is not ("android" or "ios" or "web")) platform = "android";

        // Same physical device may have switched user accounts; reassign cleanly.
        var existing = await db.UserDeviceTokens.FirstOrDefaultAsync(x => x.Token == token);
        if (existing is null)
        {
            db.UserDeviceTokens.Add(new UserDeviceToken { UserId = me, Token = token, Platform = platform, UpdatedAtUtc = Utc.Now });
        }
        else
        {
            existing.UserId = me;
            existing.Platform = platform;
            existing.UpdatedAtUtc = Utc.Now;
        }
        await db.SaveChangesAsync();
    }

    public async Task RemoveDeviceTokenAsync(string token)
    {
        var me = tenant.RequireUserId();
        var t = token.Trim();
        var existing = await db.UserDeviceTokens.FirstOrDefaultAsync(x => x.UserId == me && x.Token == t);
        if (existing is null) return;
        db.UserDeviceTokens.Remove(existing);
        await db.SaveChangesAsync();
    }

    // ---------------- helpers ----------------

    private async Task<Appointment> LoadForDecisionAsync(Guid id)
    {
        var me = tenant.RequireUserId();
        var a = await db.Appointments.FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("Randevu");
        if (a.OwnerId != me && !tenant.IsInRole(Roles.Director)) throw AppException.Forbidden();
        return a;
    }

    private async Task<HashSet<Guid>> EligibleOwnerIdsAsync(Guid? studentId = null)
    {
        var me = tenant.RequireUserId();
        var children = db.ParentStudents.Where(p => p.ParentUserId == me && (studentId == null || p.StudentUserId == studentId))
            .Select(p => p.StudentUserId);
        var classTeachers = await (from cs in db.ClassStudents
                                   where children.Contains(cs.StudentId)
                                   join c in db.Classes on cs.ClassId equals c.Id
                                   select c.TeacherId).Distinct().ToListAsync();
        var scheduleTeachers = await (from cs in db.ClassStudents
                                      where children.Contains(cs.StudentId)
                                      join sl in db.ScheduleSlots on cs.ClassId equals sl.ClassId
                                      select sl.TeacherId).Distinct().ToListAsync();
        var directors = await db.Users.Where(u => u.Role == Roles.Director && u.TenantId == tenant.TenantId && u.IsActive).Select(u => u.Id).ToListAsync();
        return classTeachers.Concat(scheduleTeachers).Concat(directors).ToHashSet();
    }

    private IQueryable<SlotDto> SlotsQuery(Guid ownerId, DateTime from, DateTime to) =>
        db.AvailabilitySlots.Where(s => s.OwnerId == ownerId && s.StartsAtUtc >= from && s.StartsAtUtc < to)
            .OrderBy(s => s.StartsAtUtc)
            .Select(s => new SlotDto(s.Id, s.OwnerId, s.StartsAtUtc, s.EndsAtUtc, s.SlotMinutes,
                db.Appointments.Any(a => a.SlotId == s.Id && (a.Status == AppointmentStatus.Requested || a.Status == AppointmentStatus.Approved))));

    private Task<List<AppointmentDto>> ProjectAsync(IQueryable<Appointment> q) =>
        (from a in q
         join o in db.Users on a.OwnerId equals o.Id
         join p in db.Users on a.ParentId equals p.Id
         join s in db.Users on a.StudentId equals s.Id
         select new AppointmentDto(a.Id, a.SlotId, a.OwnerId, o.FullName, a.ParentId, p.FullName, a.StudentId, s.FullName,
             a.StartsAtUtc, a.EndsAtUtc, a.Status, a.Note, a.ResponseNote)).ToListAsync();

    public static string Fmt(DateTime utc) => utc.ToString("dd.MM.yyyy HH:mm") + " UTC";
}
