using System.Net;
using System.Net.Http.Json;
using System.Net.Mail;
using System.Text;
using System.Text.Json;
using FirebaseAdmin;
using FirebaseAdmin.Messaging;
using Google.Apis.Auth.OAuth2;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Modules.Communication;
using Lingua.Api.Modules.Settings;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Infrastructure.Notifications;

public record NotificationDispatchRequest(
    Guid TenantId, Guid UserId, Guid? NotificationId, string Type, string Title, string Body,
    Dictionary<string, string>? Data = null, bool SendSms = false, bool SendEmail = false, bool SendPush = true);

public record DeliveryOutcome(string Provider, string Status, string? Error = null);

public class SmsConfig
{
    public string Provider { get; set; } = "";   // Netgsm | IletiMerkezi
    public string UserCode { get; set; } = "";   // Netgsm
    public string Password { get; set; } = "";   // Netgsm
    public string ApiKey { get; set; } = "";     // IletiMerkezi
    public string ApiHash { get; set; } = "";    // IletiMerkezi
    public string Sender { get; set; } = "";
    public bool IsConfigured =>
        (Provider.Equals("Netgsm", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(UserCode) && !string.IsNullOrWhiteSpace(Password) && !string.IsNullOrWhiteSpace(Sender))
        || (Provider.Equals("IletiMerkezi", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(ApiKey) && !string.IsNullOrWhiteSpace(ApiHash) && !string.IsNullOrWhiteSpace(Sender));
}

public interface ISmsProvider
{
    string Name { get; }
    Task<DeliveryOutcome> SendAsync(string phone, string message, SmsConfig cfg, CancellationToken ct);
}

public class NetgsmSmsProvider(IHttpClientFactory http) : ISmsProvider
{
    public string Name => "Netgsm";

    public async Task<DeliveryOutcome> SendAsync(string phone, string message, SmsConfig cfg, CancellationToken ct)
    {
        var qs = $"usercode={Uri.EscapeDataString(cfg.UserCode)}&password={Uri.EscapeDataString(cfg.Password)}" +
                 $"&gsmno={Uri.EscapeDataString(phone)}&message={Uri.EscapeDataString(message)}&msgheader={Uri.EscapeDataString(cfg.Sender)}&dil=TR";
        var resp = await http.CreateClient().GetStringAsync($"https://api.netgsm.com.tr/sms/send/get?{qs}", ct);
        var trimmed = resp.Trim();
        return trimmed.StartsWith("00") || trimmed.StartsWith("01") || trimmed.StartsWith("02")
            ? new(Name, "Sent")
            : new(Name, "Failed", $"Netgsm yanıtı: {trimmed}");
    }
}

public class IletiMerkeziSmsProvider(IHttpClientFactory http) : ISmsProvider
{
    public string Name => "IletiMerkezi";

    public async Task<DeliveryOutcome> SendAsync(string phone, string message, SmsConfig cfg, CancellationToken ct)
    {
        var payload = new
        {
            request = new
            {
                authentication = new { key = cfg.ApiKey, hash = cfg.ApiHash },
                order = new
                {
                    sender = cfg.Sender,
                    sendDateTime = Array.Empty<string>(),
                    iys = "1",
                    iysList = "BIREYSEL",
                    message = new { text = message, receipents = new { number = new[] { phone } } }
                }
            }
        };
        var resp = await http.CreateClient().PostAsJsonAsync("https://api.iletimerkezi.com/v1/send-sms/json", payload, ct);
        var body = await resp.Content.ReadAsStringAsync(ct);
        return resp.IsSuccessStatusCode ? new(Name, "Sent") : new(Name, "Failed", $"HTTP {(int)resp.StatusCode}: {body}");
    }
}

public interface IEmailProvider
{
    Task<DeliveryOutcome> SendAsync(string toEmail, string subject, string plainBody, CancellationToken ct);
}

public class SmtpEmailProvider(IConfiguration cfg) : IEmailProvider
{
    public async Task<DeliveryOutcome> SendAsync(string toEmail, string subject, string plainBody, CancellationToken ct)
    {
        var host = cfg["Smtp:Host"];
        if (string.IsNullOrWhiteSpace(host)) return new("FallbackLog", "Fallback", "SMTP yapılandırılmamış.");

        var port = int.TryParse(cfg["Smtp:Port"], out var p) ? p : 587;
        var ssl = !bool.TryParse(cfg["Smtp:EnableSsl"], out var s) || s;
        var user = cfg["Smtp:User"];
        var pass = cfg["Smtp:Password"];
        var from = cfg["Smtp:FromEmail"] ?? user ?? "noreply@lingua.local";
        var fromName = cfg["Smtp:FromName"] ?? "Lingua";

        using var client = new SmtpClient(host, port) { EnableSsl = ssl };
        if (!string.IsNullOrWhiteSpace(user)) client.Credentials = new NetworkCredential(user, pass);

        using var msg = new MailMessage
        {
            From = new MailAddress(from, fromName),
            Subject = subject,
            Body = WrapHtml(subject, plainBody),
            IsBodyHtml = true
        };
        msg.To.Add(toEmail);
        await client.SendMailAsync(msg, ct);
        return new("Smtp", "Sent");
    }

    private static string WrapHtml(string title, string body)
    {
        var t = WebUtility.HtmlEncode(title);
        var b = WebUtility.HtmlEncode(body).Replace("\n", "<br/>");
        return $"""
            <!doctype html><html><body style="font-family:Segoe UI,Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a">
              <div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:24px">
                <div style="font-size:18px;font-weight:700;color:#4f46e5;margin-bottom:12px">Lingua</div>
                <h2 style="font-size:16px;margin:0 0 8px">{t}</h2>
                <p style="font-size:14px;line-height:1.6;margin:0;color:#334155">{b}</p>
              </div>
            </body></html>
            """;
    }
}

public interface IPushProvider
{
    Task<(DeliveryOutcome Outcome, List<string> InvalidTokens)> SendAsync(List<string> tokens, string title, string body, Dictionary<string, string>? data, CancellationToken ct);
}

public class FirebasePushProvider(IConfiguration cfg, ILogger<FirebasePushProvider> log) : IPushProvider
{
    private static readonly object InitLock = new();
    private static bool _attempted;
    private static FirebaseMessaging? _messaging;

    private FirebaseMessaging? GetMessaging()
    {
        if (_attempted) return _messaging;
        lock (InitLock)
        {
            if (_attempted) return _messaging;
            _attempted = true;
            try
            {
                if (FirebaseApp.DefaultInstance is not null)
                {
                    _messaging = FirebaseMessaging.DefaultInstance;
                    return _messaging;
                }
                var path = cfg["Firebase:ServiceAccountPath"] ?? Environment.GetEnvironmentVariable("FIREBASE_SERVICE_ACCOUNT_PATH");
                var b64 = cfg["Firebase:ServiceAccountBase64"] ?? Environment.GetEnvironmentVariable("FIREBASE_SERVICE_ACCOUNT_BASE64");
                GoogleCredential? cred = null;
                if (!string.IsNullOrWhiteSpace(b64))
                {
                    var json = Encoding.UTF8.GetString(Convert.FromBase64String(b64.Trim()));
                    cred = GoogleCredential.FromJson(json);
                }
                else if (!string.IsNullOrWhiteSpace(path) && File.Exists(path))
                {
                    cred = GoogleCredential.FromFile(path);
                }
                if (cred is null) return null;
                var app = FirebaseApp.Create(new AppOptions { Credential = cred });
                _messaging = FirebaseMessaging.GetMessaging(app);
            }
            catch (Exception ex)
            {
                log.LogWarning(ex, "Firebase Admin başlatılamadı; push bildirimleri log fallback modunda çalışacak.");
            }
            return _messaging;
        }
    }

    public async Task<(DeliveryOutcome Outcome, List<string> InvalidTokens)> SendAsync(
        List<string> tokens, string title, string body, Dictionary<string, string>? data, CancellationToken ct)
    {
        var messaging = GetMessaging();
        if (messaging is null) return (new("FallbackLog", "Fallback", "Firebase yapılandırılmamış."), []);

        var resp = await messaging.SendEachForMulticastAsync(new MulticastMessage
        {
            Tokens = tokens,
            Notification = new Notification { Title = title, Body = body },
            Data = data ?? new Dictionary<string, string>()
        }, ct);

        var invalid = new List<string>();
        for (var i = 0; i < resp.Responses.Count; i++)
        {
            var r = resp.Responses[i];
            if (!r.IsSuccess && r.Exception?.MessagingErrorCode is MessagingErrorCode.Unregistered or MessagingErrorCode.InvalidArgument)
                invalid.Add(tokens[i]);
        }
        var status = resp.SuccessCount > 0 ? "Sent" : "Failed";
        var err = resp.FailureCount > 0 ? $"{resp.SuccessCount}/{tokens.Count} başarılı" : null;
        return (new("Firebase", status, err), invalid);
    }
}

public interface INotificationDispatcher
{
    Task DispatchAsync(NotificationDispatchRequest req, CancellationToken ct = default);
}

public class NotificationDispatcher(
    AppDbContext db, ITenantContextSetter tenantSetter, IConfiguration cfg,
    IEnumerable<ISmsProvider> smsProviders, IEmailProvider emailProvider, IPushProvider pushProvider,
    ILogger<NotificationDispatcher> log) : INotificationDispatcher
{
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    public async Task DispatchAsync(NotificationDispatchRequest req, CancellationToken ct = default)
    {
        tenantSetter.Use(req.TenantId);
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == req.UserId, ct);
        if (user is null || !user.IsActive) return;

        var payloadJson = JsonSerializer.Serialize(new { req.Type, req.Title, req.Body, req.Data });

        if (req.SendPush && user.PushOptIn) await SendPushAsync(req, payloadJson, ct);
        if (req.SendEmail && user.EmailOptIn && !string.IsNullOrWhiteSpace(user.Email)) await SendEmailAsync(req, user.Email, payloadJson, ct);
        if (req.SendSms) await SendSmsWithPolicyAsync(req, user.Phone, user.SmsOptIn, payloadJson, ct);

        await db.SaveChangesAsync(ct);
    }

    private async Task SendSmsWithPolicyAsync(NotificationDispatchRequest req, string? phone, bool smsOptIn, string payloadJson, CancellationToken ct)
    {
        var notifCfg = await db.TenantNotificationSettings.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.TenantId == req.TenantId, ct);
        var eventAllowed = notifCfg is null || req.Type switch
        {
            "AttendanceAlert" => notifCfg.AutoSmsOnAbsence,
            "InstallmentReminder" => notifCfg.AutoSmsOnPaymentDue,
            "ExamResult" => notifCfg.AutoSmsOnExamResult,
            "MakeupScheduled" => notifCfg.AutoSmsOnMakeupLesson,
            _ => true
        };

        if (notifCfg is not null && (!notifCfg.SmsEnabled || !eventAllowed))
        {
            db.SmsLogs.Add(new SmsLog
            {
                TenantId = req.TenantId, UserId = req.UserId, PhoneNumber = phone ?? "-", EventType = req.Type,
                MessageBody = req.Body, Status = SmsLogStatus.SkippedOptOut,
                ProviderResponse = !notifCfg.SmsEnabled ? "Kurum SMS gönderimi kapalı." : $"Olay kuralı kapalı ({req.Type})."
            });
            return;
        }

        if (!smsOptIn || string.IsNullOrWhiteSpace(phone))
        {
            db.SmsLogs.Add(new SmsLog
            {
                TenantId = req.TenantId, UserId = req.UserId, PhoneNumber = phone ?? "-", EventType = req.Type,
                MessageBody = req.Body, Status = SmsLogStatus.SkippedOptOut,
                ProviderResponse = !smsOptIn ? "Kullanıcı SMS izni kapalı." : "Telefon numarası yok."
            });
            Log(req, "Sms", "Policy", phone ?? "-", "Skipped", "Opt-out veya telefon yok.", payloadJson);
            return;
        }

        // If TenantNotificationSettings is configured with Mock, log directly as Sent (Mock).
        if (notifCfg is not null && notifCfg.SmsProvider == TenantSmsProvider.Mock)
        {
            db.SmsLogs.Add(new SmsLog
            {
                TenantId = req.TenantId, UserId = req.UserId, PhoneNumber = phone.Trim(), EventType = req.Type,
                MessageBody = $"{req.Title}: {req.Body}", Status = SmsLogStatus.Sent, ProviderResponse = "Sent (Mock)"
            });
            Log(req, "Sms", "Mock", phone.Trim(), "Sent", "Sent (Mock)", payloadJson);
            return;
        }

        await SendSmsAsync(req, phone, payloadJson, ct);
    }

    private async Task SendPushAsync(NotificationDispatchRequest req, string payloadJson, CancellationToken ct)
    {
        var tokens = await db.UserDeviceTokens.Where(t => t.UserId == req.UserId).ToListAsync(ct);
        if (tokens.Count == 0)
        {
            Log(req, "Push", "Firebase", "-", "Skipped", "Kayıtlı cihaz token'ı yok.", payloadJson);
            return;
        }
        try
        {
            var data = new Dictionary<string, string>(req.Data ?? []) { ["type"] = req.Type };
            if (req.NotificationId is { } nid) data["notificationId"] = nid.ToString();
            var (outcome, invalid) = await pushProvider.SendAsync(tokens.Select(t => t.Token).ToList(), req.Title, req.Body, data, ct);
            if (invalid.Count > 0)
                db.UserDeviceTokens.RemoveRange(tokens.Where(t => invalid.Contains(t.Token)));
            Log(req, "Push", outcome.Provider, $"{tokens.Count} cihaz", outcome.Status, outcome.Error, payloadJson);
        }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Push gönderimi başarısız (user={UserId})", req.UserId);
            Log(req, "Push", "Firebase", $"{tokens.Count} cihaz", "Failed", ex.Message, payloadJson);
        }
    }

    private async Task SendEmailAsync(NotificationDispatchRequest req, string email, string payloadJson, CancellationToken ct)
    {
        try
        {
            var outcome = await emailProvider.SendAsync(email, req.Title, req.Body, ct);
            Log(req, "Email", outcome.Provider, email, outcome.Status, outcome.Error, payloadJson);
        }
        catch (Exception ex)
        {
            log.LogWarning(ex, "E-posta gönderimi başarısız (to={Email})", email);
            Log(req, "Email", "Smtp", email, "Failed", ex.Message, payloadJson);
        }
    }

    private async Task SendSmsAsync(NotificationDispatchRequest req, string phone, string payloadJson, CancellationToken ct)
    {
        var tenant = await db.Tenants.FirstOrDefaultAsync(t => t.Id == req.TenantId, ct);
        // Prefer TenantNotificationSettings credentials (Netgsm/IletiMerkezi) when set, then Tenant.SmsSettingsJson, then system Sms:*.
        var notifCfg = await db.TenantNotificationSettings.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.TenantId == req.TenantId, ct);
        SmsConfig? tenantCfg = null;
        if (notifCfg is not null && notifCfg.SmsProvider != TenantSmsProvider.Mock)
        {
            var dec = SecretBox.Decrypt(notifCfg.SmsPasswordEncrypted, cfg) ?? "";
            tenantCfg = new SmsConfig
            {
                Provider = notifCfg.SmsProvider.ToString(),
                UserCode = notifCfg.SmsUsername ?? "", Password = dec,
                ApiKey = notifCfg.SmsUsername ?? "", ApiHash = dec,
                Sender = notifCfg.SmsSenderHeader ?? ""
            };
        }
        else if (!string.IsNullOrWhiteSpace(tenant?.SmsSettingsJson))
        {
            try { tenantCfg = JsonSerializer.Deserialize<SmsConfig>(tenant.SmsSettingsJson, JsonOpts); }
            catch { /* invalid tenant json -> ignore and fall back to system */ }
        }

        var useOwn = tenantCfg?.IsConfigured == true;
        var activeCfg = useOwn ? tenantCfg! : cfg.GetSection("Sms").Get<SmsConfig>() ?? new SmsConfig();
        if (!activeCfg.IsConfigured)
        {
            Log(req, "Sms", "FallbackLog", phone, "Fallback", "SMS sağlayıcısı yapılandırılmamış.", payloadJson);
            return;
        }

        if (!useOwn && tenant is not null)
        {
            var ym = Utc.Now.ToString("yyyy-MM");
            if (tenant.SmsQuotaResetMonth != ym)
            {
                tenant.UsedSmsThisMonth = 0;
                tenant.SmsQuotaResetMonth = ym;
            }
            if (tenant.MonthlySmsQuota > 0 && tenant.UsedSmsThisMonth >= tenant.MonthlySmsQuota)
            {
                Log(req, "Sms", activeCfg.Provider, phone, "Skipped", $"Aylık SMS kotası doldu ({tenant.MonthlySmsQuota}).", payloadJson);
                return;
            }
            if (tenant.SmsCredit <= 0)
            {
                Log(req, "Sms", activeCfg.Provider, phone, "Skipped", "Kurumun SMS kredisi yetersiz.", payloadJson);
                return;
            }
        }
        else if (!useOwn)
        {
            Log(req, "Sms", activeCfg.Provider, phone, "Skipped", "Kurum bulunamadı.", payloadJson);
            return;
        }

        var provider = smsProviders.FirstOrDefault(p => p.Name.Equals(activeCfg.Provider, StringComparison.OrdinalIgnoreCase));
        if (provider is null)
        {
            Log(req, "Sms", "FallbackLog", phone, "Fallback", $"Bilinmeyen SMS sağlayıcısı: {activeCfg.Provider}", payloadJson);
            return;
        }

        try
        {
            var rawText = $"{req.Title}: {req.Body}";
            var smsText = notifCfg?.StripTurkishChars == true ? PhoneHelper.StripTurkish(rawText) : rawText;
            var outcome = await provider.SendAsync(phone, smsText, activeCfg, ct);
            if (outcome.Status == "Sent" && !useOwn && tenant is not null)
            {
                tenant.SmsCredit = Math.Max(0, tenant.SmsCredit - 1);
                tenant.UsedSmsThisMonth++;
            }
            db.SmsLogs.Add(new SmsLog
            {
                TenantId = req.TenantId, UserId = req.UserId, PhoneNumber = phone.Trim(), EventType = req.Type,
                MessageBody = $"{req.Title}: {req.Body}",
                Status = outcome.Status == "Sent" ? SmsLogStatus.Sent : SmsLogStatus.Failed,
                ProviderResponse = outcome.Error ?? outcome.Status
            });
            Log(req, "Sms", outcome.Provider, phone, outcome.Status, outcome.Error, payloadJson);
        }
        catch (Exception ex)
        {
            log.LogWarning(ex, "SMS gönderimi başarısız (to={Phone})", phone);
            Log(req, "Sms", provider.Name, phone, "Failed", ex.Message, payloadJson);
        }
    }

    private void Log(NotificationDispatchRequest req, string channel, string provider, string recipient, string status, string? error, string payloadJson)
    {
        db.NotificationDeliveryLogs.Add(new NotificationDeliveryLog
        {
            TenantId = req.TenantId, NotificationId = req.NotificationId, UserId = req.UserId,
            Channel = channel, Provider = provider, Recipient = recipient, Status = status,
            Error = error, PayloadJson = payloadJson, SentAtUtc = Utc.Now
        });
    }
}
