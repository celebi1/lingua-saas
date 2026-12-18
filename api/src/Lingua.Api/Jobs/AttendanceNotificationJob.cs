using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Infrastructure.Notifications;
using Lingua.Api.Modules.Attendance;
using Lingua.Api.Modules.Communication;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Jobs;

/// <summary>Notifies parents when a student is marked Absent or Late.</summary>
public class AttendanceNotificationJob(
    AppDbContext db, ITenantContextSetter tenant, INotificationDispatcher dispatcher, ILogger<AttendanceNotificationJob> log)
{
    public async Task NotifyAsync(Guid tenantId, Guid sessionId)
    {
        tenant.Use(tenantId);
        var session = await db.AttendanceSessions.Include(s => s.Records).FirstOrDefaultAsync(s => s.Id == sessionId);
        if (session is null) return;

        var flagged = session.Records.Where(r => r.Status is AttendanceStatus.Absent or AttendanceStatus.Late && r.NotifiedAtUtc is null).ToList();
        if (flagged.Count == 0) return;

        var clsName = await db.Classes.Where(c => c.Id == session.ClassId).Select(c => c.Name).FirstOrDefaultAsync() ?? "Sınıf";
        var sIds = flagged.Select(r => r.StudentId).ToList();
        var sNames = await db.Users.Where(u => sIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName);
        var links = await db.ParentStudents.Where(p => sIds.Contains(p.StudentUserId)).ToListAsync();

        var notifCfg = await db.TenantNotificationSettings.FirstOrDefaultAsync();
        var tpl = notifCfg?.TemplateAbsence;
        var now = Utc.Now;
        var created = new List<AppNotification>();
        foreach (var r in flagged)
        {
            var sName = sNames.GetValueOrDefault(r.StudentId, "Öğrenci");
            var label = r.Status == AttendanceStatus.Absent ? "devamsız" : "geç kaldı";
            var dateStr = session.LessonAtUtc.ToString("dd.MM.yyyy HH:mm");
            var body = r.Status == AttendanceStatus.Absent && !string.IsNullOrWhiteSpace(tpl)
                ? tpl.Replace("{OgrenciAdi}", sName).Replace("{Tarih}", dateStr).Replace("{Sinif}", clsName)
                : $"{sName}, {dateStr} UTC dersinde {label} olarak işaretlendi.";
            foreach (var p in links.Where(l => l.StudentUserId == r.StudentId))
            {
                var n = new AppNotification
                {
                    UserId = p.ParentUserId, Type = "AttendanceAlert", Title = $"Yoklama bildirimi ({clsName})",
                    Body = body,
                    RelatedId = session.Id
                };
                db.AppNotifications.Add(n);
                created.Add(n);
            }
            r.NotifiedAtUtc = now;
        }
        await db.SaveChangesAsync();

        var data = new Dictionary<string, string> { ["sessionId"] = session.Id.ToString(), ["route"] = "attendance" };
        foreach (var n in created)
        {
            await dispatcher.DispatchAsync(new NotificationDispatchRequest(
                tenantId, n.UserId, n.Id, n.Type, n.Title, n.Body, data,
                SendSms: true, SendEmail: true, SendPush: true));
        }
        log.LogInformation("Dispatched {Count} attendance notifications for session {SessionId}", created.Count, sessionId);
    }
}
