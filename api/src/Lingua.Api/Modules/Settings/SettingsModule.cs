using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Infrastructure.Notifications;
using Lingua.Api.Modules.Academic;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Settings;

public enum TenantSmsProvider { Mock, Netgsm, IletiMerkezi }
public enum SmsLogStatus { Sent, Failed, SkippedOptOut }

// ---------- Entities ----------
public class TenantNotificationSettings : TenantEntity
{
    public TenantSmsProvider SmsProvider { get; set; } = TenantSmsProvider.Mock;
    public string? SmsUsername { get; set; }
    public string? SmsPasswordEncrypted { get; set; }
    public string? SmsSenderHeader { get; set; }
    public bool SmsEnabled { get; set; }
    public bool AutoSmsOnAbsence { get; set; } = true;
    public bool AutoSmsOnPaymentDue { get; set; } = true;
    public bool AutoSmsOnExamResult { get; set; }
    public bool AutoSmsOnMakeupLesson { get; set; } = true;
    public string TemplateAbsence { get; set; } = "Sayın veli, {OgrenciAdi} {Tarih} tarihindeki {Sinif} dersine katılmamıştır.";
    public string TemplatePayment { get; set; } = "Sayın veli, {OgrenciAdi} için {Tarih} vadeli taksit hatırlatması: {Tutar} TL.";
    public string TemplateExam { get; set; } = "Sayın veli, {OgrenciAdi} {Sinif} sınavını tamamladı. Başarı: %{Puan}.";
    public string QuietHoursStart { get; set; } = "09:00";
    public string QuietHoursEnd { get; set; } = "21:00";
    public int PaymentReminderDaysBefore { get; set; } = 3;
    public bool StripTurkishChars { get; set; }
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

public class SmsLog : TenantEntity
{
    public Guid? UserId { get; set; }
    public string PhoneNumber { get; set; } = "";
    public string EventType { get; set; } = "";
    public string MessageBody { get; set; } = "";
    public SmsLogStatus Status { get; set; }
    public string? ProviderResponse { get; set; }
}

// ---------- DTOs ----------
public record TenantLanguageDto(Guid Id, TargetLang Code, string Name, bool IsActive, int SortOrder, int LevelCount);
public record UpsertLanguageDto([Required] TargetLang Code, [Required, MaxLength(100)] string Name, bool IsActive = true, int SortOrder = 0);

public record TenantLevelDto(Guid Id, Guid LanguageId, string Code, string Name, int SortOrder, bool IsActive);
public record UpsertLevelDto([Required, MaxLength(30)] string Code, [Required, MaxLength(100)] string Name, int SortOrder = 0, bool IsActive = true);

public record NotificationSettingsDto(
    TenantSmsProvider SmsProvider, string? SmsUsername, bool HasPassword, string? SmsPasswordMasked, string? SmsSenderHeader,
    bool SmsEnabled, bool AutoSmsOnAbsence, bool AutoSmsOnPaymentDue, bool AutoSmsOnExamResult, bool AutoSmsOnMakeupLesson,
    string TemplateAbsence, string TemplatePayment, string TemplateExam,
    string QuietHoursStart, string QuietHoursEnd, int PaymentReminderDaysBefore, bool StripTurkishChars);

public record UpdateNotificationSettingsDto(
    TenantSmsProvider SmsProvider, [MaxLength(150)] string? SmsUsername, [MaxLength(300)] string? SmsPassword,
    [MaxLength(50)] string? SmsSenderHeader, bool SmsEnabled,
    bool AutoSmsOnAbsence, bool AutoSmsOnPaymentDue, bool AutoSmsOnExamResult, bool AutoSmsOnMakeupLesson,
    [Required, MaxLength(500)] string TemplateAbsence, [Required, MaxLength(500)] string TemplatePayment, [Required, MaxLength(500)] string TemplateExam,
    [MaxLength(5)] string? QuietHoursStart = null, [MaxLength(5)] string? QuietHoursEnd = null,
    [Range(0, 30)] int? PaymentReminderDaysBefore = null, bool? StripTurkishChars = null);

public record TestSmsDto([Required, MaxLength(30)] string PhoneNumber, [MaxLength(500)] string? Message);
public record SmsLogDto(Guid Id, Guid? UserId, string? UserName, string PhoneNumber, string EventType, string MessageBody, SmsLogStatus Status, string? ProviderResponse, DateTime CreatedAtUtc);

// ---------- Stateless AES encryption keyed from Jwt:Key (survives container restarts) ----------
public static class SecretBox
{
    private static byte[] DeriveKey(IConfiguration cfg)
    {
        var raw = cfg["Jwt:Key"] ?? "lingua-default-key";
        return SHA256.HashData(Encoding.UTF8.GetBytes($"sms-secret:{raw}"));
    }

    public static string Encrypt(string plain, IConfiguration cfg)
    {
        using var aes = Aes.Create();
        aes.Key = DeriveKey(cfg);
        aes.GenerateIV();
        using var enc = aes.CreateEncryptor();
        var input = Encoding.UTF8.GetBytes(plain);
        var cipher = enc.TransformFinalBlock(input, 0, input.Length);
        var combined = new byte[aes.IV.Length + cipher.Length];
        Buffer.BlockCopy(aes.IV, 0, combined, 0, aes.IV.Length);
        Buffer.BlockCopy(cipher, 0, combined, aes.IV.Length, cipher.Length);
        return Convert.ToBase64String(combined);
    }

    public static string? Decrypt(string? encoded, IConfiguration cfg)
    {
        if (string.IsNullOrWhiteSpace(encoded)) return null;
        try
        {
            var combined = Convert.FromBase64String(encoded);
            using var aes = Aes.Create();
            aes.Key = DeriveKey(cfg);
            var iv = new byte[16];
            Buffer.BlockCopy(combined, 0, iv, 0, 16);
            aes.IV = iv;
            using var dec = aes.CreateDecryptor();
            var plain = dec.TransformFinalBlock(combined, 16, combined.Length - 16);
            return Encoding.UTF8.GetString(plain);
        }
        catch { return null; }
    }
}

// ---------- Default 6 languages + A1..C2 seeder ----------
public static class DefaultLanguageSeeder
{
    private static readonly (TargetLang Code, string Name, int Order)[] Defaults =
    [
        (TargetLang.EN, "İngilizce", 1),
        (TargetLang.DE, "Almanca", 2),
        (TargetLang.FR, "Fransızca", 3),
        (TargetLang.ES, "İspanyolca", 4),
        (TargetLang.RU, "Rusça", 5),
        (TargetLang.AR, "Arapça", 6),
    ];

    private static readonly string[] Cefr = ["A1", "A2", "B1", "B2", "C1", "C2"];

    public static async Task EnsureForTenantAsync(AppDbContext db, Guid tenantId, CancellationToken ct = default)
    {
        var existing = await db.Languages.IgnoreQueryFilters()
            .Where(l => l.TenantId == tenantId)
            .Include(l => l.Levels)
            .ToListAsync(ct);

        var addedAny = false;
        foreach (var (code, name, order) in Defaults)
        {
            var lang = existing.FirstOrDefault(l => l.Code == code);
            if (lang is null)
            {
                lang = new Language { TenantId = tenantId, Code = code, Name = name, IsActive = true, SortOrder = order };
                for (var i = 0; i < Cefr.Length; i++)
                    lang.Levels.Add(new Level { TenantId = tenantId, Code = Cefr[i], Name = Cefr[i], OrderNo = i + 1, IsActive = true });
                db.Languages.Add(lang);
                addedAny = true;
            }
            else
            {
                for (var i = 0; i < Cefr.Length; i++)
                {
                    var lvCode = Cefr[i];
                    if (lang.Levels.Any(lv => string.Equals(lv.Code, lvCode, StringComparison.OrdinalIgnoreCase) || string.Equals(lv.Name, lvCode, StringComparison.OrdinalIgnoreCase)))
                        continue;
                    db.Levels.Add(new Level { TenantId = tenantId, LanguageId = lang.Id, Code = lvCode, Name = lvCode, OrderNo = i + 1, IsActive = true });
                    addedAny = true;
                }
            }
        }
        if (addedAny) await db.SaveChangesAsync(ct);
    }
}

// ---------- ISmsSender ----------
public interface ISmsSender
{
    Task<SmsLogDto> SendAsync(Guid tenantId, Guid? userId, string phoneNumber, string eventType, string message, bool isTest = false, CancellationToken ct = default);
}

public class TenantSmsSender(AppDbContext db, IConfiguration cfg, IEnumerable<ISmsProvider> providers) : ISmsSender
{
    public async Task<SmsLogDto> SendAsync(Guid tenantId, Guid? userId, string phoneNumber, string eventType, string message, bool isTest = false, CancellationToken ct = default)
    {
        var settings = await db.TenantNotificationSettings.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.TenantId == tenantId, ct)
            ?? new TenantNotificationSettings { TenantId = tenantId };

        var phone = PhoneHelper.NormalizeTr(phoneNumber, required: true)!;
        var finalMsg = settings.StripTurkishChars ? PhoneHelper.StripTurkish(message) : message;
        var log = new SmsLog { TenantId = tenantId, UserId = userId, PhoneNumber = phone, EventType = eventType, MessageBody = finalMsg };

        if (!isTest && !settings.SmsEnabled)
        {
            log.Status = SmsLogStatus.SkippedOptOut;
            log.ProviderResponse = "Kurum SMS gönderimi kapalı.";
        }
        else if (settings.SmsProvider == TenantSmsProvider.Mock)
        {
            log.Status = SmsLogStatus.Sent;
            log.ProviderResponse = "Sent (Mock)";
        }
        else
        {
            var secret = SecretBox.Decrypt(settings.SmsPasswordEncrypted, cfg) ?? "";
            var smsCfg = new SmsConfig
            {
                Provider = settings.SmsProvider.ToString(),
                UserCode = settings.SmsUsername ?? "",
                Password = secret,
                ApiKey = settings.SmsUsername ?? "",
                ApiHash = secret,
                Sender = settings.SmsSenderHeader ?? ""
            };
            var provider = providers.FirstOrDefault(p => p.Name.Equals(smsCfg.Provider, StringComparison.OrdinalIgnoreCase));
            if (provider is null || !smsCfg.IsConfigured)
            {
                log.Status = SmsLogStatus.Failed;
                log.ProviderResponse = $"{settings.SmsProvider} API bilgileri eksik.";
            }
            else
            {
                try
                {
                    var outcome = await provider.SendAsync(phone, finalMsg, smsCfg, ct);
                    log.Status = outcome.Status == "Sent" ? SmsLogStatus.Sent : SmsLogStatus.Failed;
                    log.ProviderResponse = outcome.Error ?? outcome.Status;
                }
                catch (Exception ex)
                {
                    log.Status = SmsLogStatus.Failed;
                    log.ProviderResponse = ex.Message;
                }
            }
        }

        db.SmsLogs.Add(log);
        await db.SaveChangesAsync(ct);
        return new(log.Id, log.UserId, null, log.PhoneNumber, log.EventType, log.MessageBody, log.Status, log.ProviderResponse, log.CreatedAtUtc);
    }
}

// ---------- Service ----------
public class SettingsService(AppDbContext db, ITenantContext tenant, IConfiguration cfg, ISmsSender smsSender)
{
    public async Task<List<TenantLanguageDto>> ListLanguagesAsync(bool activeOnly)
    {
        var tid = tenant.RequireTenantId();
        if (!await db.Languages.AnyAsync()) await DefaultLanguageSeeder.EnsureForTenantAsync(db, tid);
        var q = db.Languages.AsQueryable();
        if (activeOnly) q = q.Where(l => l.IsActive);
        return await q.OrderBy(l => l.SortOrder).ThenBy(l => l.Name)
            .Select(l => new TenantLanguageDto(l.Id, l.Code, l.Name, l.IsActive, l.SortOrder,
                db.Levels.Count(lv => lv.LanguageId == l.Id))).ToListAsync();
    }

    public async Task<TenantLanguageDto> CreateLanguageAsync(UpsertLanguageDto dto)
    {
        if (await db.Languages.AnyAsync(l => l.Code == dto.Code)) throw AppException.Conflict("Bu dil zaten tanımlı.");
        var e = new Language { Code = dto.Code, Name = dto.Name.Trim(), IsActive = dto.IsActive, SortOrder = dto.SortOrder };
        db.Languages.Add(e);
        await db.SaveChangesAsync();
        return new(e.Id, e.Code, e.Name, e.IsActive, e.SortOrder, 0);
    }

    public async Task<TenantLanguageDto> UpdateLanguageAsync(Guid id, UpsertLanguageDto dto)
    {
        var e = await db.Languages.FirstOrDefaultAsync(l => l.Id == id) ?? throw AppException.NotFound("Dil");
        if (e.Code != dto.Code && await db.Languages.AnyAsync(l => l.Code == dto.Code))
            throw AppException.Conflict("Bu dil kodu zaten tanımlı.");
        e.Code = dto.Code; e.Name = dto.Name.Trim(); e.IsActive = dto.IsActive; e.SortOrder = dto.SortOrder;
        await db.SaveChangesAsync();
        var count = await db.Levels.CountAsync(lv => lv.LanguageId == id);
        return new(e.Id, e.Code, e.Name, e.IsActive, e.SortOrder, count);
    }

    public async Task DeleteLanguageAsync(Guid id)
    {
        var e = await db.Languages.FirstOrDefaultAsync(l => l.Id == id) ?? throw AppException.NotFound("Dil");
        if (await db.Classes.AnyAsync(c => c.LanguageId == id))
            throw AppException.Conflict("Bu dile bağlı sınıflar var; silmek yerine pasif yapabilirsiniz.");
        db.Languages.Remove(e);
        await db.SaveChangesAsync();
    }

    public async Task<List<TenantLevelDto>> ListLevelsAsync(Guid languageId, bool activeOnly)
    {
        var q = db.Levels.Where(l => l.LanguageId == languageId);
        if (activeOnly) q = q.Where(l => l.IsActive);
        return await q.OrderBy(l => l.OrderNo).ThenBy(l => l.Name)
            .Select(l => new TenantLevelDto(l.Id, l.LanguageId, string.IsNullOrEmpty(l.Code) ? l.Name : l.Code, l.Name, l.OrderNo, l.IsActive)).ToListAsync();
    }

    public async Task<TenantLevelDto> CreateLevelAsync(Guid languageId, UpsertLevelDto dto)
    {
        if (!await db.Languages.AnyAsync(l => l.Id == languageId)) throw AppException.NotFound("Dil");
        var e = new Level { LanguageId = languageId, Code = dto.Code.Trim().ToUpperInvariant(), Name = dto.Name.Trim(), OrderNo = dto.SortOrder, IsActive = dto.IsActive };
        db.Levels.Add(e);
        await db.SaveChangesAsync();
        return new(e.Id, e.LanguageId, e.Code, e.Name, e.OrderNo, e.IsActive);
    }

    public async Task<TenantLevelDto> UpdateLevelAsync(Guid languageId, Guid levelId, UpsertLevelDto dto)
    {
        var e = await db.Levels.FirstOrDefaultAsync(l => l.Id == levelId && l.LanguageId == languageId) ?? throw AppException.NotFound("Seviye");
        e.Code = dto.Code.Trim().ToUpperInvariant(); e.Name = dto.Name.Trim(); e.OrderNo = dto.SortOrder; e.IsActive = dto.IsActive;
        await db.SaveChangesAsync();
        return new(e.Id, e.LanguageId, e.Code, e.Name, e.OrderNo, e.IsActive);
    }

    public async Task DeleteLevelAsync(Guid languageId, Guid levelId)
    {
        var e = await db.Levels.FirstOrDefaultAsync(l => l.Id == levelId && l.LanguageId == languageId) ?? throw AppException.NotFound("Seviye");
        if (await db.Classes.AnyAsync(c => c.LevelId == levelId))
            throw AppException.Conflict("Bu seviyeye bağlı sınıflar var; silmek yerine pasif yapabilirsiniz.");
        db.Levels.Remove(e);
        await db.SaveChangesAsync();
    }

    // ---- Notifications ----
    private async Task<TenantNotificationSettings> GetOrCreateNotifAsync()
    {
        var s = await db.TenantNotificationSettings.FirstOrDefaultAsync();
        if (s is not null) return s;
        s = new TenantNotificationSettings();
        db.TenantNotificationSettings.Add(s);
        await db.SaveChangesAsync();
        return s;
    }

    public async Task<NotificationSettingsDto> GetNotificationSettingsAsync() => ToDto(await GetOrCreateNotifAsync());

    public async Task<NotificationSettingsDto> UpdateNotificationSettingsAsync(UpdateNotificationSettingsDto dto)
    {
        var s = await GetOrCreateNotifAsync();
        s.SmsProvider = dto.SmsProvider;
        s.SmsUsername = dto.SmsUsername?.Trim();
        if (!string.IsNullOrWhiteSpace(dto.SmsPassword) && dto.SmsPassword.Trim() != "••••••••")
            s.SmsPasswordEncrypted = SecretBox.Encrypt(dto.SmsPassword.Trim(), cfg);
        s.SmsSenderHeader = dto.SmsSenderHeader?.Trim();
        s.SmsEnabled = dto.SmsEnabled;
        s.AutoSmsOnAbsence = dto.AutoSmsOnAbsence;
        s.AutoSmsOnPaymentDue = dto.AutoSmsOnPaymentDue;
        s.AutoSmsOnExamResult = dto.AutoSmsOnExamResult;
        s.AutoSmsOnMakeupLesson = dto.AutoSmsOnMakeupLesson;
        s.TemplateAbsence = dto.TemplateAbsence.Trim();
        s.TemplatePayment = dto.TemplatePayment.Trim();
        s.TemplateExam = dto.TemplateExam.Trim();
        if (!string.IsNullOrWhiteSpace(dto.QuietHoursStart)) s.QuietHoursStart = dto.QuietHoursStart.Trim();
        if (!string.IsNullOrWhiteSpace(dto.QuietHoursEnd)) s.QuietHoursEnd = dto.QuietHoursEnd.Trim();
        if (dto.PaymentReminderDaysBefore is { } days) s.PaymentReminderDaysBefore = days;
        if (dto.StripTurkishChars is { } strip) s.StripTurkishChars = strip;
        s.UpdatedAtUtc = Utc.Now;
        await db.SaveChangesAsync();
        return ToDto(s);
    }

    public Task<SmsLogDto> SendTestSmsAsync(TestSmsDto dto, CancellationToken ct)
    {
        var body = string.IsNullOrWhiteSpace(dto.Message) ? "Lingua test SMS mesajıdır." : dto.Message.Trim();
        return smsSender.SendAsync(tenant.RequireTenantId(), tenant.UserId, dto.PhoneNumber, "TestSms", body, isTest: true, ct);
    }

    public async Task<List<SmsLogDto>> ListSmsLogsAsync(int limit)
    {
        var rows = await db.SmsLogs.OrderByDescending(x => x.CreatedAtUtc).Take(Math.Clamp(limit, 1, 200)).ToListAsync();
        var uIds = rows.Where(r => r.UserId != null).Select(r => r.UserId!.Value).Distinct().ToList();
        var names = uIds.Count == 0 ? new() : await db.Users.Where(u => uIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName);
        return rows.Select(r => new SmsLogDto(r.Id, r.UserId, r.UserId is { } id ? names.GetValueOrDefault(id) : null,
            r.PhoneNumber, r.EventType, r.MessageBody, r.Status, r.ProviderResponse, r.CreatedAtUtc)).ToList();
    }

    private static NotificationSettingsDto ToDto(TenantNotificationSettings s)
    {
        var has = !string.IsNullOrEmpty(s.SmsPasswordEncrypted);
        return new(s.SmsProvider, s.SmsUsername, has, has ? "••••••••" : null, s.SmsSenderHeader,
            s.SmsEnabled, s.AutoSmsOnAbsence, s.AutoSmsOnPaymentDue, s.AutoSmsOnExamResult, s.AutoSmsOnMakeupLesson,
            s.TemplateAbsence, s.TemplatePayment, s.TemplateExam,
            string.IsNullOrWhiteSpace(s.QuietHoursStart) ? "09:00" : s.QuietHoursStart,
            string.IsNullOrWhiteSpace(s.QuietHoursEnd) ? "21:00" : s.QuietHoursEnd,
            s.PaymentReminderDaysBefore, s.StripTurkishChars);
    }
}

// ---------- Controller ----------
[ApiController, Authorize, Route("api/v1/settings")]
public class SettingsController(SettingsService svc) : ControllerBase
{
    [HttpGet("languages")] public async Task<IActionResult> Languages([FromQuery] bool activeOnly = false) => Ok(await svc.ListLanguagesAsync(activeOnly));
    [HttpPost("languages"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> CreateLanguage(UpsertLanguageDto dto) => Ok(await svc.CreateLanguageAsync(dto));
    [HttpPut("languages/{id:guid}"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> UpdateLanguage(Guid id, UpsertLanguageDto dto) => Ok(await svc.UpdateLanguageAsync(id, dto));
    [HttpDelete("languages/{id:guid}"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> DeleteLanguage(Guid id) { await svc.DeleteLanguageAsync(id); return NoContent(); }

    [HttpGet("languages/{languageId:guid}/levels")] public async Task<IActionResult> Levels(Guid languageId, [FromQuery] bool activeOnly = false) => Ok(await svc.ListLevelsAsync(languageId, activeOnly));
    [HttpPost("languages/{languageId:guid}/levels"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> CreateLevel(Guid languageId, UpsertLevelDto dto) => Ok(await svc.CreateLevelAsync(languageId, dto));
    [HttpPut("languages/{languageId:guid}/levels/{levelId:guid}"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> UpdateLevel(Guid languageId, Guid levelId, UpsertLevelDto dto) => Ok(await svc.UpdateLevelAsync(languageId, levelId, dto));
    [HttpDelete("languages/{languageId:guid}/levels/{levelId:guid}"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> DeleteLevel(Guid languageId, Guid levelId) { await svc.DeleteLevelAsync(languageId, levelId); return NoContent(); }

    [HttpGet("notifications"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> GetNotif() => Ok(await svc.GetNotificationSettingsAsync());
    [HttpPut("notifications"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> UpdateNotif(UpdateNotificationSettingsDto dto) => Ok(await svc.UpdateNotificationSettingsAsync(dto));
    [HttpPost("notifications/test-sms"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> TestSms(TestSmsDto dto, CancellationToken ct) => Ok(await svc.SendTestSmsAsync(dto, ct));
    [HttpGet("notifications/sms-logs"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> SmsLogs([FromQuery] int limit = 100) => Ok(await svc.ListSmsLogsAsync(limit));
}
