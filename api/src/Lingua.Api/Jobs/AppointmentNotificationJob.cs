using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Infrastructure.Notifications;
using Lingua.Api.Modules.Communication;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Jobs;

/// <summary>
/// Hangfire jobs. Jobs run outside HTTP, so the tenant is passed as a parameter and set on the ambient context
/// before any query (global TenantId filter stays active).
/// </summary>
public class AppointmentNotificationJob(
    AppDbContext db, ITenantContextSetter tenant, INotificationDispatcher dispatcher, ILogger<AppointmentNotificationJob> log)
{
    public Task SendApprovedAsync(Guid tenantId, Guid appointmentId) => RunAsync(tenantId, appointmentId, reminder: false);
    public Task SendReminderAsync(Guid tenantId, Guid appointmentId) => RunAsync(tenantId, appointmentId, reminder: true);

    private async Task RunAsync(Guid tenantId, Guid appointmentId, bool reminder)
    {
        tenant.Use(tenantId);
        var a = await db.Appointments.FirstOrDefaultAsync(x => x.Id == appointmentId);
        if (a is null || a.Status != AppointmentStatus.Approved) return;   // cancelled or changed meanwhile
        if (reminder && a.ReminderSentAtUtc is not null) return;           // idempotent on retry

        var when = AppointmentService.Fmt(a.StartsAtUtc);
        var (type, title, body) = reminder
            ? ("AppointmentReminder", "Randevu hatırlatması", $"Randevunuz 1 saat içinde başlıyor: {when}.")
            : ("AppointmentApproved", "Randevu onaylandı", $"Randevunuz onaylandı: {when}.");

        var created = new List<AppNotification>();
        foreach (var userId in new[] { a.ParentId, a.OwnerId })
        {
            var n = new AppNotification { UserId = userId, Type = type, Title = title, Body = body, RelatedId = a.Id };
            db.AppNotifications.Add(n);
            created.Add(n);
        }
        if (reminder) a.ReminderSentAtUtc = Utc.Now;

        await db.SaveChangesAsync();

        var data = new Dictionary<string, string> { ["appointmentId"] = a.Id.ToString(), ["route"] = "appointments" };
        foreach (var n in created)
        {
            await dispatcher.DispatchAsync(new NotificationDispatchRequest(
                tenantId, n.UserId, n.Id, type, title, body, data,
                SendSms: true, SendEmail: true, SendPush: true));
        }
        log.LogInformation("{Type} notifications dispatched for appointment {Id}", type, a.Id);
    }
}
