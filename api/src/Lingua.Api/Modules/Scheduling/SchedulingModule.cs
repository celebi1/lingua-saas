using System.ComponentModel.DataAnnotations;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Infrastructure.Notifications;
using Lingua.Api.Modules.Academic;
using Lingua.Api.Modules.Attendance;
using Lingua.Api.Modules.Communication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Scheduling;

public enum MakeupStatus { Scheduled, Completed, Cancelled }

// ---------- Entities ----------
public class ClassroomRoom : TenantEntity
{
    public string Name { get; set; } = "";
    public int Capacity { get; set; } = 12;
}

public class ScheduleSlot : TenantEntity
{
    public Guid ClassId { get; set; }
    public Guid TeacherId { get; set; }
    public Guid RoomId { get; set; }
    public DayOfWeek DayOfWeek { get; set; }
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }
}

public class MakeupLesson : TenantEntity
{
    public Guid StudentId { get; set; }
    public Guid ClassId { get; set; }
    public Guid TeacherId { get; set; }
    public Guid? RoomId { get; set; }
    public Guid? AttendanceRecordId { get; set; }
    public DateTime ScheduledAtUtc { get; set; }
    public int DurationMinutes { get; set; } = 45;
    public string? Topic { get; set; }
    public string? Note { get; set; }
    public MakeupStatus Status { get; set; } = MakeupStatus.Scheduled;
    public DateTime? CompletedAtUtc { get; set; }
}

// ---------- DTOs ----------
public record CreateRoomDto([Required, MaxLength(100)] string Name, [Range(1, 500)] int Capacity = 12);
public record RoomDto(Guid Id, string Name, int Capacity);

public record CreateScheduleSlotDto([Required] Guid ClassId, [Required] Guid TeacherId, [Required] Guid RoomId, DayOfWeek DayOfWeek, [Required] string StartTime, [Required] string EndTime);
public record BulkCreateScheduleSlotsDto([Required] Guid ClassId, [Required] Guid TeacherId, [Required] Guid RoomId, [Required, MinLength(1)] List<DayOfWeek> Days, [Required] string StartTime, [Required] string EndTime);
public record ScheduleSlotDto(Guid Id, Guid ClassId, string ClassName, Guid TeacherId, string TeacherName, Guid RoomId, string RoomName, DayOfWeek DayOfWeek, string StartTime, string EndTime);

public record AbsenceCandidateDto(Guid AttendanceRecordId, Guid StudentId, string StudentName, Guid ClassId, string ClassName, DateTime LessonAtUtc, bool HasMakeup);

public record CreateMakeupDto(
    [Required] Guid StudentId, [Required] Guid ClassId, Guid? TeacherId, Guid? RoomId, Guid? AttendanceRecordId,
    DateTimeOffset ScheduledAt, [Range(15, 240)] int DurationMinutes = 45, [MaxLength(200)] string? Topic = null, [MaxLength(500)] string? Note = null);

public record MakeupLessonDto(
    Guid Id, Guid StudentId, string StudentName, Guid ClassId, string ClassName, Guid TeacherId, string TeacherName,
    Guid? RoomId, string? RoomName, Guid? AttendanceRecordId, DateTime ScheduledAtUtc, int DurationMinutes,
    string? Topic, string? Note, MakeupStatus Status, DateTime? CompletedAtUtc);

// ---------- Service ----------
public class SchedulingService(AppDbContext db, ITenantContext tenant, ClassAccess classes, INotificationDispatcher dispatcher)
{
    public Task<List<RoomDto>> ListRoomsAsync()
        => db.ClassroomRooms.OrderBy(r => r.Name).Select(r => new RoomDto(r.Id, r.Name, r.Capacity)).ToListAsync();

    public async Task<RoomDto> CreateRoomAsync(CreateRoomDto dto)
    {
        var name = dto.Name.Trim();
        if (await db.ClassroomRooms.AnyAsync(r => r.Name.ToLower() == name.ToLower()))
            throw AppException.Conflict("Bu isimde bir derslik zaten var.");
        var e = new ClassroomRoom { Name = name, Capacity = dto.Capacity };
        db.ClassroomRooms.Add(e);
        await db.SaveChangesAsync();
        return new(e.Id, e.Name, e.Capacity);
    }

    public async Task DeleteRoomAsync(Guid id)
    {
        var r = await db.ClassroomRooms.FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("Derslik");
        if (await db.ScheduleSlots.AnyAsync(s => s.RoomId == id))
            throw AppException.Conflict("Ders programında kullanılan derslik silinemez.");
        db.ClassroomRooms.Remove(r);
        await db.SaveChangesAsync();
    }

    public async Task<List<ScheduleSlotDto>> ListSlotsAsync(Guid? classId, Guid? teacherId, Guid? roomId)
    {
        var me = tenant.RequireUserId();
        var q = db.ScheduleSlots.AsQueryable();
        switch (tenant.Role)
        {
            case Roles.Director: break;
            case Roles.Teacher: q = q.Where(s => s.TeacherId == me); break;
            case Roles.Student:
                q = q.Where(s => db.ClassStudents.Any(cs => cs.ClassId == s.ClassId && cs.StudentId == me));
                break;
            case Roles.Parent:
                q = q.Where(s => db.ClassStudents.Any(cs => cs.ClassId == s.ClassId &&
                    db.ParentStudents.Any(p => p.ParentUserId == me && p.StudentUserId == cs.StudentId)));
                break;
            default: throw AppException.Forbidden();
        }
        if (classId is { } c) q = q.Where(s => s.ClassId == c);
        if (teacherId is { } t && tenant.IsInRole(Roles.Director)) q = q.Where(s => s.TeacherId == t);
        if (roomId is { } r) q = q.Where(s => s.RoomId == r);

        var rows = await (from s in q
                          join cls in db.Classes on s.ClassId equals cls.Id
                          join u in db.Users on s.TeacherId equals u.Id
                          join rm in db.ClassroomRooms on s.RoomId equals rm.Id
                          orderby s.DayOfWeek, s.StartTime
                          select new { s.Id, s.ClassId, ClassName = cls.Name, s.TeacherId, TeacherName = u.FullName, s.RoomId, RoomName = rm.Name, s.DayOfWeek, s.StartTime, s.EndTime }).ToListAsync();
        return rows.Select(r => new ScheduleSlotDto(r.Id, r.ClassId, r.ClassName, r.TeacherId, r.TeacherName, r.RoomId, r.RoomName,
            r.DayOfWeek, r.StartTime.ToString("HH:mm"), r.EndTime.ToString("HH:mm"))).ToList();
    }

    private static string DayTr(DayOfWeek d) => d switch
    {
        DayOfWeek.Monday => "Pazartesi", DayOfWeek.Tuesday => "Salı", DayOfWeek.Wednesday => "Çarşamba",
        DayOfWeek.Thursday => "Perşembe", DayOfWeek.Friday => "Cuma", DayOfWeek.Saturday => "Cumartesi", _ => "Pazar"
    };

    private async Task EnsureNoConflictAsync(DayOfWeek day, TimeOnly start, TimeOnly end, Guid classId, string className, Guid teacherId, string teacherName, Guid roomId, string roomName, Guid? ignoreId = null)
    {
        var baseQ = db.ScheduleSlots.Where(s => s.DayOfWeek == day && s.StartTime < end && s.EndTime > start && (ignoreId == null || s.Id != ignoreId));
        if (await baseQ.AnyAsync(s => s.TeacherId == teacherId))
            throw AppException.Conflict($"{DayTr(day)} {start:HH:mm}-{end:HH:mm}: {teacherName} için başka bir ders çakışması var.");
        if (await baseQ.AnyAsync(s => s.RoomId == roomId))
            throw AppException.Conflict($"{DayTr(day)} {start:HH:mm}-{end:HH:mm}: {roomName} dersliği başka bir sınıf tarafından kullanılıyor.");
        if (await baseQ.AnyAsync(s => s.ClassId == classId))
            throw AppException.Conflict($"{DayTr(day)} {start:HH:mm}-{end:HH:mm}: {className} sınıfının başka bir dersi var.");
    }

    public async Task<ScheduleSlotDto> CreateSlotAsync(CreateScheduleSlotDto dto)
    {
        if (!TimeOnly.TryParseExact(dto.StartTime.Trim(), "HH:mm", out var start)
            || !TimeOnly.TryParseExact(dto.EndTime.Trim(), "HH:mm", out var end) || end <= start)
            throw AppException.BadRequest("Saatler HH:mm biçiminde olmalı ve bitiş başlangıçtan sonra olmalıdır.");

        var cls = await db.Classes.FirstOrDefaultAsync(c => c.Id == dto.ClassId) ?? throw AppException.NotFound("Sınıf");
        var teacher = await db.Users.FirstOrDefaultAsync(u => u.Id == dto.TeacherId && u.Role == Roles.Teacher) ?? throw AppException.NotFound("Öğretmen");
        var room = await db.ClassroomRooms.FirstOrDefaultAsync(r => r.Id == dto.RoomId) ?? throw AppException.NotFound("Derslik");

        await EnsureNoConflictAsync(dto.DayOfWeek, start, end, cls.Id, cls.Name, teacher.Id, teacher.FullName, room.Id, room.Name);

        var e = new ScheduleSlot { ClassId = cls.Id, TeacherId = teacher.Id, RoomId = room.Id, DayOfWeek = dto.DayOfWeek, StartTime = start, EndTime = end };
        db.ScheduleSlots.Add(e);
        await db.SaveChangesAsync();
        return new(e.Id, cls.Id, cls.Name, teacher.Id, teacher.FullName, room.Id, room.Name, e.DayOfWeek, start.ToString("HH:mm"), end.ToString("HH:mm"));
    }

    public async Task<List<ScheduleSlotDto>> BulkCreateSlotsAsync(BulkCreateScheduleSlotsDto dto)
    {
        if (!TimeOnly.TryParseExact(dto.StartTime.Trim(), "HH:mm", out var start)
            || !TimeOnly.TryParseExact(dto.EndTime.Trim(), "HH:mm", out var end) || end <= start)
            throw AppException.BadRequest("Saatler HH:mm biçiminde olmalı ve bitiş başlangıçtan sonra olmalıdır.");

        var cls = await db.Classes.FirstOrDefaultAsync(c => c.Id == dto.ClassId) ?? throw AppException.NotFound("Sınıf");
        var teacher = await db.Users.FirstOrDefaultAsync(u => u.Id == dto.TeacherId && u.Role == Roles.Teacher) ?? throw AppException.NotFound("Öğretmen");
        var room = await db.ClassroomRooms.FirstOrDefaultAsync(r => r.Id == dto.RoomId) ?? throw AppException.NotFound("Derslik");

        var days = dto.Days.Distinct().ToList();
        foreach (var day in days)
            await EnsureNoConflictAsync(day, start, end, cls.Id, cls.Name, teacher.Id, teacher.FullName, room.Id, room.Name);

        var created = days.Select(day => new ScheduleSlot { ClassId = cls.Id, TeacherId = teacher.Id, RoomId = room.Id, DayOfWeek = day, StartTime = start, EndTime = end }).ToList();
        db.ScheduleSlots.AddRange(created);
        await db.SaveChangesAsync();
        return created.Select(e => new ScheduleSlotDto(e.Id, cls.Id, cls.Name, teacher.Id, teacher.FullName, room.Id, room.Name, e.DayOfWeek, start.ToString("HH:mm"), end.ToString("HH:mm"))).ToList();
    }

    public async Task<ScheduleSlotDto> UpdateSlotAsync(Guid id, CreateScheduleSlotDto dto)
    {
        var e = await db.ScheduleSlots.FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("Ders dilimi");
        if (!TimeOnly.TryParseExact(dto.StartTime.Trim(), "HH:mm", out var start)
            || !TimeOnly.TryParseExact(dto.EndTime.Trim(), "HH:mm", out var end) || end <= start)
            throw AppException.BadRequest("Saatler HH:mm biçiminde olmalı ve bitiş başlangıçtan sonra olmalıdır.");

        var cls = await db.Classes.FirstOrDefaultAsync(c => c.Id == dto.ClassId) ?? throw AppException.NotFound("Sınıf");
        var teacher = await db.Users.FirstOrDefaultAsync(u => u.Id == dto.TeacherId && u.Role == Roles.Teacher) ?? throw AppException.NotFound("Öğretmen");
        var room = await db.ClassroomRooms.FirstOrDefaultAsync(r => r.Id == dto.RoomId) ?? throw AppException.NotFound("Derslik");

        await EnsureNoConflictAsync(dto.DayOfWeek, start, end, cls.Id, cls.Name, teacher.Id, teacher.FullName, room.Id, room.Name, ignoreId: id);

        e.ClassId = cls.Id; e.TeacherId = teacher.Id; e.RoomId = room.Id; e.DayOfWeek = dto.DayOfWeek; e.StartTime = start; e.EndTime = end;
        await db.SaveChangesAsync();
        return new(e.Id, cls.Id, cls.Name, teacher.Id, teacher.FullName, room.Id, room.Name, e.DayOfWeek, start.ToString("HH:mm"), end.ToString("HH:mm"));
    }

    public async Task DeleteSlotAsync(Guid id)
    {
        var s = await db.ScheduleSlots.FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("Ders dilimi");
        db.ScheduleSlots.Remove(s);
        await db.SaveChangesAsync();
    }

    public async Task<List<AbsenceCandidateDto>> ListAbsencesAsync(Guid? classId)
    {
        var me = tenant.RequireUserId();
        var q = from r in db.AttendanceRecords
                where r.Status == AttendanceStatus.Absent
                join s in db.AttendanceSessions on r.SessionId equals s.Id
                join c in db.Classes on s.ClassId equals c.Id
                join u in db.Users on r.StudentId equals u.Id
                select new { r.Id, r.StudentId, u.FullName, s.ClassId, ClassName = c.Name, c.TeacherId, s.LessonAtUtc };
        if (tenant.IsInRole(Roles.Teacher)) q = q.Where(x => x.TeacherId == me);
        if (classId is { } cid) q = q.Where(x => x.ClassId == cid);

        var list = await q.OrderByDescending(x => x.LessonAtUtc).Take(60).ToListAsync();
        var recIds = list.Select(x => x.Id).ToList();
        var existing = (await db.MakeupLessons.Where(m => m.AttendanceRecordId != null && recIds.Contains(m.AttendanceRecordId.Value) && m.Status != MakeupStatus.Cancelled)
            .Select(m => m.AttendanceRecordId!.Value).ToListAsync()).ToHashSet();

        return list.Select(x => new AbsenceCandidateDto(x.Id, x.StudentId, x.FullName, x.ClassId, x.ClassName, x.LessonAtUtc, existing.Contains(x.Id))).ToList();
    }

    public async Task<List<MakeupLessonDto>> ListMakeupsAsync()
    {
        var me = tenant.RequireUserId();
        var q = db.MakeupLessons.AsQueryable();
        q = tenant.Role switch
        {
            Roles.Director => q,
            Roles.Teacher => q.Where(m => m.TeacherId == me),
            Roles.Student => q.Where(m => m.StudentId == me),
            Roles.Parent => q.Where(m => db.ParentStudents.Any(p => p.ParentUserId == me && p.StudentUserId == m.StudentId)),
            _ => throw AppException.Forbidden()
        };
        var list = await q.OrderByDescending(m => m.ScheduledAtUtc).Take(100).ToListAsync();
        return await MapMakeupsAsync(list);
    }

    public async Task<MakeupLessonDto> CreateMakeupAsync(CreateMakeupDto dto)
    {
        var cls = await classes.RequireManageAsync(dto.ClassId);
        var student = await db.Users.FirstOrDefaultAsync(u => u.Id == dto.StudentId && u.Role == Roles.Student) ?? throw AppException.NotFound("Öğrenci");
        var teacherId = tenant.IsInRole(Roles.Teacher) ? tenant.RequireUserId() : (dto.TeacherId ?? cls.TeacherId);
        if (dto.RoomId is { } rid && !await db.ClassroomRooms.AnyAsync(r => r.Id == rid)) throw AppException.NotFound("Derslik");

        var when = Utc.From(dto.ScheduledAt);
        var e = new MakeupLesson
        {
            StudentId = student.Id, ClassId = cls.Id, TeacherId = teacherId, RoomId = dto.RoomId,
            AttendanceRecordId = dto.AttendanceRecordId, ScheduledAtUtc = when, DurationMinutes = dto.DurationMinutes,
            Topic = dto.Topic?.Trim(), Note = dto.Note?.Trim(), Status = MakeupStatus.Scheduled
        };
        db.MakeupLessons.Add(e);

        var parentIds = await db.ParentStudents.Where(p => p.StudentUserId == student.Id).Select(p => p.ParentUserId).ToListAsync();
        var recipients = parentIds.Append(student.Id).Distinct().ToList();
        var title = $"Telafi dersi planlandı ({cls.Name})";
        var body = $"{when:dd.MM.yyyy HH:mm} UTC tarihinde {dto.DurationMinutes} dk telafi dersi planlandı." + (string.IsNullOrWhiteSpace(e.Topic) ? "" : $" Konu: {e.Topic}");

        var notifs = recipients.Select(uid => new AppNotification { UserId = uid, Type = "MakeupScheduled", Title = title, Body = body, RelatedId = e.Id }).ToList();
        db.AppNotifications.AddRange(notifs);
        await db.SaveChangesAsync();

        var tid = tenant.RequireTenantId();
        foreach (var n in notifs)
        {
            await dispatcher.DispatchAsync(new NotificationDispatchRequest(
                tid, n.UserId, n.Id, n.Type, title, body, new() { ["route"] = "schedule" }, SendSms: true, SendEmail: true, SendPush: true));
        }

        return (await MapMakeupsAsync([e])).First();
    }

    public async Task<MakeupLessonDto> SetMakeupStatusAsync(Guid id, MakeupStatus status)
    {
        var m = await db.MakeupLessons.FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("Telafi dersi");
        if (!tenant.IsInRole(Roles.Director) && m.TeacherId != tenant.UserId) throw AppException.Forbidden();
        m.Status = status;
        m.CompletedAtUtc = status == MakeupStatus.Completed ? Utc.Now : null;
        await db.SaveChangesAsync();
        return (await MapMakeupsAsync([m])).First();
    }

    private async Task<List<MakeupLessonDto>> MapMakeupsAsync(List<MakeupLesson> list)
    {
        var uIds = list.SelectMany(m => new[] { m.StudentId, m.TeacherId }).Distinct().ToList();
        var cIds = list.Select(m => m.ClassId).Distinct().ToList();
        var rIds = list.Where(m => m.RoomId != null).Select(m => m.RoomId!.Value).Distinct().ToList();
        var users = await db.Users.Where(u => uIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName);
        var cls = await db.Classes.Where(c => cIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, c => c.Name);
        var rooms = await db.ClassroomRooms.Where(r => rIds.Contains(r.Id)).ToDictionaryAsync(r => r.Id, r => r.Name);
        return list.Select(m => new MakeupLessonDto(
            m.Id, m.StudentId, users.GetValueOrDefault(m.StudentId, ""), m.ClassId, cls.GetValueOrDefault(m.ClassId, ""),
            m.TeacherId, users.GetValueOrDefault(m.TeacherId, ""), m.RoomId, m.RoomId is { } rid ? rooms.GetValueOrDefault(rid) : null,
            m.AttendanceRecordId, m.ScheduledAtUtc, m.DurationMinutes, m.Topic, m.Note, m.Status, m.CompletedAtUtc)).ToList();
    }
}

// ---------- Controller ----------
[ApiController, Authorize, Route("api/v1/scheduling")]
public class SchedulingController(SchedulingService svc) : ControllerBase
{
    private const string Staff = $"{Roles.Director},{Roles.Teacher}";

    [HttpGet("rooms"), Authorize(Roles = Staff)] public async Task<IActionResult> Rooms() => Ok(await svc.ListRoomsAsync());
    [HttpPost("rooms"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> CreateRoom(CreateRoomDto dto) => Ok(await svc.CreateRoomAsync(dto));
    [HttpDelete("rooms/{id:guid}"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> DeleteRoom(Guid id) { await svc.DeleteRoomAsync(id); return NoContent(); }

    [HttpGet("slots")] public async Task<IActionResult> Slots([FromQuery] Guid? classId, [FromQuery] Guid? teacherId, [FromQuery] Guid? roomId) => Ok(await svc.ListSlotsAsync(classId, teacherId, roomId));
    [HttpPost("slots"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> CreateSlot(CreateScheduleSlotDto dto) => Ok(await svc.CreateSlotAsync(dto));
    [HttpPost("slots/bulk"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> BulkCreateSlots(BulkCreateScheduleSlotsDto dto) => Ok(await svc.BulkCreateSlotsAsync(dto));
    [HttpPut("slots/{id:guid}"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> UpdateSlot(Guid id, CreateScheduleSlotDto dto) => Ok(await svc.UpdateSlotAsync(id, dto));
    [HttpDelete("slots/{id:guid}"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> DeleteSlot(Guid id) { await svc.DeleteSlotAsync(id); return NoContent(); }

    [HttpGet("absences"), Authorize(Roles = Staff)] public async Task<IActionResult> Absences([FromQuery] Guid? classId) => Ok(await svc.ListAbsencesAsync(classId));
    [HttpGet("makeups")] public async Task<IActionResult> Makeups() => Ok(await svc.ListMakeupsAsync());
    [HttpPost("makeups"), Authorize(Roles = Staff)] public async Task<IActionResult> CreateMakeup(CreateMakeupDto dto) => Ok(await svc.CreateMakeupAsync(dto));
    [HttpPost("makeups/{id:guid}/complete"), Authorize(Roles = Staff)] public async Task<IActionResult> CompleteMakeup(Guid id) => Ok(await svc.SetMakeupStatusAsync(id, MakeupStatus.Completed));
    [HttpPost("makeups/{id:guid}/cancel"), Authorize(Roles = Staff)] public async Task<IActionResult> CancelMakeup(Guid id) => Ok(await svc.SetMakeupStatusAsync(id, MakeupStatus.Cancelled));
}
