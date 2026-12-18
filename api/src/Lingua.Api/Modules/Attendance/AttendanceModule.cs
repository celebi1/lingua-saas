using System.ComponentModel.DataAnnotations;
using Hangfire;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Jobs;
using Lingua.Api.Modules.Academic;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Attendance;

public enum AttendanceStatus { Present, Absent, Late, Excused }

public class AttendanceSession : TenantEntity
{
    public Guid ClassId { get; set; }
    public DateTime LessonAtUtc { get; set; } = DateTime.UtcNow;
    public Guid TakenBy { get; set; }
    public List<AttendanceRecord> Records { get; set; } = [];
}

public class AttendanceRecord : TenantEntity
{
    public Guid SessionId { get; set; }
    public Guid StudentId { get; set; }
    public AttendanceStatus Status { get; set; } = AttendanceStatus.Present;
    public string? Note { get; set; }
    public DateTime? NotifiedAtUtc { get; set; }
}

// ---------- DTOs ----------
public record AttendanceRecordInput([Required] Guid StudentId, [Required] AttendanceStatus Status, [MaxLength(300)] string? Note);
public record TakeAttendanceDto(DateTimeOffset? LessonAt, [Required, MinLength(1)] List<AttendanceRecordInput> Records);

public record AttendanceRecordDto(Guid Id, Guid StudentId, string StudentName, AttendanceStatus Status, string? Note, DateTime? NotifiedAtUtc);
public record AttendanceSessionDto(Guid Id, Guid ClassId, DateTime LessonAtUtc, int Present, int Absent, int Late, int Excused, List<AttendanceRecordDto> Records);

public record StudentAttendanceItemDto(Guid SessionId, Guid ClassId, string ClassName, DateTime LessonAtUtc, AttendanceStatus Status, string? Note);
public record StudentAttendanceDto(Guid StudentId, string StudentName, int Total, int Present, int Absent, int Late, int Excused, decimal AttendancePercent, List<StudentAttendanceItemDto> Items);

public record ClassAttendanceSummaryDto(Guid ClassId, string ClassName, int Sessions, int Present, int Absent, int Late, int Excused, decimal AttendancePercent);

// ---------- Service ----------
public class AttendanceService(AppDbContext db, ITenantContext tenant, ClassAccess access, IBackgroundJobClient jobs)
{
    public async Task<AttendanceSessionDto> TakeAsync(Guid classId, TakeAttendanceDto dto)
    {
        await access.RequireManageAsync(classId);
        var enrolled = (await db.ClassStudents.Where(cs => cs.ClassId == classId).Select(cs => cs.StudentId).ToListAsync()).ToHashSet();
        var byStudent = dto.Records.GroupBy(r => r.StudentId).ToDictionary(g => g.Key, g => g.Last());
        if (byStudent.Keys.Any(id => !enrolled.Contains(id)))
            throw AppException.BadRequest("Sınıfa kayıtlı olmayan öğrenci var.");

        var lessonAt = dto.LessonAt is { } x ? Utc.From(x) : Utc.Now;
        var session = new AttendanceSession { ClassId = classId, LessonAtUtc = lessonAt, TakenBy = tenant.RequireUserId() };
        foreach (var r in byStudent.Values)
            session.Records.Add(new AttendanceRecord { StudentId = r.StudentId, Status = r.Status, Note = r.Note?.Trim() });

        db.AttendanceSessions.Add(session);
        await db.SaveChangesAsync();

        if (session.Records.Any(r => r.Status is AttendanceStatus.Absent or AttendanceStatus.Late))
        {
            var tid = tenant.RequireTenantId();
            var sid = session.Id;
            jobs.Enqueue<AttendanceNotificationJob>(j => j.NotifyAsync(tid, sid));
        }

        return (await MapSessionsAsync([session])).First();
    }

    public async Task<List<AttendanceSessionDto>> ListClassAsync(Guid classId, DateTime? from, DateTime? to)
    {
        await access.RequireManageAsync(classId);
        var q = db.AttendanceSessions.Include(s => s.Records).Where(s => s.ClassId == classId);
        if (from is { } f) q = q.Where(s => s.LessonAtUtc >= f);
        if (to is { } t) q = q.Where(s => s.LessonAtUtc <= t);
        var list = await q.OrderByDescending(s => s.LessonAtUtc).Take(60).ToListAsync();
        return await MapSessionsAsync(list);
    }

    public async Task<StudentAttendanceDto> GetStudentAsync(Guid studentId, DateTime? from, DateTime? to)
    {
        var me = tenant.RequireUserId();
        var ok = tenant.Role switch
        {
            Roles.Director or Roles.SuperAdmin => true,
            Roles.Student => me == studentId,
            Roles.Parent => await db.ParentStudents.AnyAsync(p => p.ParentUserId == me && p.StudentUserId == studentId),
            Roles.Teacher => await db.ClassStudents.AnyAsync(cs => cs.StudentId == studentId && db.Classes.Any(c => c.Id == cs.ClassId && c.TeacherId == me)),
            _ => false
        };
        if (!ok) throw AppException.Forbidden();

        var student = await db.Users.FirstOrDefaultAsync(u => u.Id == studentId) ?? throw AppException.NotFound("Öğrenci");
        var q = from r in db.AttendanceRecords
                where r.StudentId == studentId
                join s in db.AttendanceSessions on r.SessionId equals s.Id
                join c in db.Classes on s.ClassId equals c.Id
                select new { s.Id, s.ClassId, c.Name, s.LessonAtUtc, r.Status, r.Note };
        if (from is { } f) q = q.Where(x => x.LessonAtUtc >= f);
        if (to is { } t) q = q.Where(x => x.LessonAtUtc <= t);

        var rows = await q.OrderByDescending(x => x.LessonAtUtc).ToListAsync();
        var present = rows.Count(x => x.Status == AttendanceStatus.Present);
        var absent = rows.Count(x => x.Status == AttendanceStatus.Absent);
        var late = rows.Count(x => x.Status == AttendanceStatus.Late);
        var excused = rows.Count(x => x.Status == AttendanceStatus.Excused);
        var pct = rows.Count == 0 ? 100m : Math.Round((present + late) * 100m / rows.Count, 1);

        return new(studentId, student.FullName, rows.Count, present, absent, late, excused, pct,
            rows.Select(x => new StudentAttendanceItemDto(x.Id, x.ClassId, x.Name, x.LessonAtUtc, x.Status, x.Note)).ToList());
    }

    public async Task<List<ClassAttendanceSummaryDto>> SummaryAsync()
    {
        var classes = await db.Classes.OrderBy(c => c.Name).Select(c => new { c.Id, c.Name }).ToListAsync();
        var sessions = await db.AttendanceSessions.Include(s => s.Records).ToListAsync();
        return classes.Select(c =>
        {
            var cs = sessions.Where(s => s.ClassId == c.Id).ToList();
            var recs = cs.SelectMany(s => s.Records).ToList();
            var p = recs.Count(r => r.Status == AttendanceStatus.Present);
            var a = recs.Count(r => r.Status == AttendanceStatus.Absent);
            var l = recs.Count(r => r.Status == AttendanceStatus.Late);
            var e = recs.Count(r => r.Status == AttendanceStatus.Excused);
            var pct = recs.Count == 0 ? 0m : Math.Round((p + l) * 100m / recs.Count, 1);
            return new ClassAttendanceSummaryDto(c.Id, c.Name, cs.Count, p, a, l, e, pct);
        }).ToList();
    }

    private async Task<List<AttendanceSessionDto>> MapSessionsAsync(List<AttendanceSession> sessions)
    {
        var sIds = sessions.SelectMany(s => s.Records).Select(r => r.StudentId).Distinct().ToList();
        var names = await db.Users.Where(u => sIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName);
        return sessions.Select(s => new AttendanceSessionDto(
            s.Id, s.ClassId, s.LessonAtUtc,
            s.Records.Count(r => r.Status == AttendanceStatus.Present),
            s.Records.Count(r => r.Status == AttendanceStatus.Absent),
            s.Records.Count(r => r.Status == AttendanceStatus.Late),
            s.Records.Count(r => r.Status == AttendanceStatus.Excused),
            s.Records.Select(r => new AttendanceRecordDto(r.Id, r.StudentId, names.GetValueOrDefault(r.StudentId, ""), r.Status, r.Note, r.NotifiedAtUtc))
                .OrderBy(r => r.StudentName).ToList())).ToList();
    }
}

// ---------- Controller ----------
[ApiController, Authorize, Route("api/v1")]
public class AttendanceController(AttendanceService svc) : ControllerBase
{
    private const string Staff = $"{Roles.Director},{Roles.Teacher}";

    [HttpPost("classes/{classId:guid}/attendance"), Authorize(Roles = Staff)]
    public async Task<IActionResult> Take(Guid classId, TakeAttendanceDto dto) => Ok(await svc.TakeAsync(classId, dto));

    [HttpGet("classes/{classId:guid}/attendance"), Authorize(Roles = Staff)]
    public async Task<IActionResult> ListClass(Guid classId, [FromQuery] DateTime? from, [FromQuery] DateTime? to)
        => Ok(await svc.ListClassAsync(classId, from?.ToUniversalTime(), to?.ToUniversalTime()));

    [HttpGet("attendance/students/{studentId:guid}")]
    public async Task<IActionResult> Student(Guid studentId, [FromQuery] DateTime? from, [FromQuery] DateTime? to)
        => Ok(await svc.GetStudentAsync(studentId, from?.ToUniversalTime(), to?.ToUniversalTime()));

    [HttpGet("attendance/summary"), Authorize(Roles = Roles.Director)]
    public async Task<IActionResult> Summary() => Ok(await svc.SummaryAsync());
}
