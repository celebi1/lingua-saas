using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Infrastructure.Notifications;
using Lingua.Api.Modules.Attendance;
using Lingua.Api.Modules.Communication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Games;

public class StudentStreak : TenantEntity
{
    public Guid StudentId { get; set; }
    public int CurrentStreakDays { get; set; }
    public int LongestStreakDays { get; set; }
    public DateOnly? LastActivityDateTr { get; set; }
    public int FreezeCount { get; set; }
}

public record StreakDto(
    Guid StudentId, int CurrentStreakDays, int LongestStreakDays, DateOnly? LastActivityDateTr,
    int FreezeCount, bool CompletedToday, int WeeklyXp, int WeeklySessions, int WeeklyGoal);

public class StreakService(AppDbContext db, ITenantContext tenant)
{
    public const int DefaultWeeklyGoalSessions = 5;

    public static TimeZoneInfo GetIstanbulTz()
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById("Europe/Istanbul"); }
        catch { return TimeZoneInfo.FindSystemTimeZoneById("Turkey Standard Time"); }
    }

    public static DateOnly TodayTr() => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(Utc.Now, GetIstanbulTz()));

    /// <summary>Updates a student's daily streak in Europe/Istanbul timezone. Idempotent within the same day.</summary>
    public async Task RecordActivityAsync(Guid studentId, CancellationToken ct = default)
    {
        var today = TodayTr();
        var s = await db.StudentStreaks.FirstOrDefaultAsync(x => x.StudentId == studentId, ct);
        if (s is null)
        {
            db.StudentStreaks.Add(new StudentStreak
            {
                StudentId = studentId, CurrentStreakDays = 1, LongestStreakDays = 1, LastActivityDateTr = today
            });
            await db.SaveChangesAsync(ct);
            return;
        }

        if (s.LastActivityDateTr == today) return;

        if (s.LastActivityDateTr == today.AddDays(-1))
        {
            s.CurrentStreakDays++;
        }
        else if (s.LastActivityDateTr == today.AddDays(-2) && s.FreezeCount > 0)
        {
            s.FreezeCount--;
            s.CurrentStreakDays++;
        }
        else
        {
            s.CurrentStreakDays = 1;
        }

        if (s.CurrentStreakDays > s.LongestStreakDays) s.LongestStreakDays = s.CurrentStreakDays;
        s.LastActivityDateTr = today;
        await db.SaveChangesAsync(ct);
    }

    public async Task<StreakDto> GetForStudentAsync(Guid studentId)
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

        var s = await db.StudentStreaks.FirstOrDefaultAsync(x => x.StudentId == studentId);
        var todayTr = TodayTr();
        var isCurrent = s is not null && (s.LastActivityDateTr == todayTr || s.LastActivityDateTr == todayTr.AddDays(-1));

        var utcToday = Utc.Now.Date;
        var weekStart = utcToday.AddDays(-(((int)utcToday.DayOfWeek + 6) % 7));
        var sessions = await db.GameSessions
            .Where(g => g.StudentId == studentId && g.CompletedAtUtc >= weekStart)
            .Select(g => g.Xp).ToListAsync();

        return new(
            studentId,
            isCurrent ? s!.CurrentStreakDays : 0,
            s?.LongestStreakDays ?? 0,
            s?.LastActivityDateTr,
            s?.FreezeCount ?? 0,
            s?.LastActivityDateTr == todayTr,
            sessions.Sum(),
            sessions.Count,
            DefaultWeeklyGoalSessions);
    }
}

/// <summary>Hangfire recurring job: Sunday 19:00 Europe/Istanbul. Sends one summary Push/Email per active parent.</summary>
public class WeeklyParentDigestJob(
    AppDbContext db, ITenantContextSetter tenantSetter, INotificationDispatcher dispatcher, ILogger<WeeklyParentDigestJob> log)
{
    public async Task RunAsync()
    {
        var since = Utc.Now.AddDays(-7);
        var tenants = await db.Tenants.Where(t => t.IsActive && t.WeeklyDigestEnabled).Select(t => new { t.Id, t.Name }).ToListAsync();

        foreach (var t in tenants)
        {
            tenantSetter.Use(t.Id);
            var links = await db.ParentStudents.ToListAsync();
            if (links.Count == 0) continue;

            var byParent = links.GroupBy(l => l.ParentUserId).ToList();
            var allStudents = links.Select(l => l.StudentUserId).Distinct().ToList();
            var names = await db.Users.Where(u => allStudents.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName);

            foreach (var grp in byParent)
            {
                var lines = new List<string>();
                foreach (var link in grp)
                {
                    var sid = link.StudentUserId;
                    var sName = names.GetValueOrDefault(sid, "Öğrenci");
                    var xp = await db.GameSessions.Where(g => g.StudentId == sid && g.CompletedAtUtc >= since).SumAsync(g => (int?)g.Xp) ?? 0;
                    var words = await db.SrsStates.CountAsync(s => s.StudentId == sid && s.LastReviewedAtUtc >= since);
                    var streak = await db.StudentStreaks.Where(s => s.StudentId == sid).Select(s => (int?)s.CurrentStreakDays).FirstOrDefaultAsync() ?? 0;
                    var att = await db.AttendanceRecords
                        .Where(r => r.StudentId == sid && db.AttendanceSessions.Any(s => s.Id == r.SessionId && s.LessonAtUtc >= since))
                        .Select(r => r.Status).ToListAsync();
                    var absent = att.Count(a => a == AttendanceStatus.Absent);
                    var exams = await db.ExamAttempts.Where(e => e.StudentId == sid && e.SubmittedAtUtc >= since)
                        .Select(e => e.MaxScore == 0 ? 0m : e.Score * 100m / e.MaxScore).ToListAsync();
                    var examText = exams.Count == 0 ? "sınav yok" : $"{exams.Count} sınav (ort. %{Math.Round(exams.Average(), 0)})";

                    lines.Add($"• {sName}: {words} kelime, {xp} XP, {streak} gün seri, {att.Count} ders ({absent} devamsız), {examText}.");
                }

                var title = $"Haftalık Gelişim Özeti — {t.Name}";
                var body = "Bu haftaki öğrenci özeti:\n" + string.Join("\n", lines);
                var n = new AppNotification { UserId = grp.Key, Type = "WeeklyDigest", Title = title, Body = body };
                db.AppNotifications.Add(n);
                await db.SaveChangesAsync();

                await dispatcher.DispatchAsync(new NotificationDispatchRequest(
                    t.Id, grp.Key, n.Id, n.Type, title, body,
                    new() { ["route"] = "attendance" }, SendEmail: true, SendPush: true));
            }
        }
        log.LogInformation("Weekly parent digest job finished.");
    }
}

[ApiController, Authorize, Route("api/v1/streaks")]
public class StreakController(StreakService svc, ITenantContext tenant) : ControllerBase
{
    [HttpGet("mine"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Mine() => Ok(await svc.GetForStudentAsync(tenant.RequireUserId()));

    [HttpGet("students/{studentId:guid}")]
    public async Task<IActionResult> ForStudent(Guid studentId) => Ok(await svc.GetForStudentAsync(studentId));
}
