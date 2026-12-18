using System.ComponentModel.DataAnnotations;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Compliance;

public static class ConsentTypes
{
    public const string CurrentVersion = "1.0";
    public const string Kvkk = "KvkkAydinlatma";
    public const string Marketing = "IletisimIzni";
}

// ---------- Entities ----------
public class AuditLog : Entity
{
    public Guid? TenantId { get; set; }
    public Guid? UserId { get; set; }
    public string? UserRole { get; set; }
    public string EntityName { get; set; } = "";
    public string EntityId { get; set; } = "";
    /// <summary>Added | Modified | Deleted</summary>
    public string Action { get; set; } = "";
    public string? OldValuesJson { get; set; }
    public string? NewValuesJson { get; set; }
    public string? IpAddress { get; set; }
}

public class ConsentRecord : TenantEntity
{
    public Guid UserId { get; set; }
    public string ConsentType { get; set; } = ConsentTypes.Kvkk;
    public string Version { get; set; } = ConsentTypes.CurrentVersion;
    public bool Accepted { get; set; }
    public string? IpAddress { get; set; }
    public DateTime AcceptedAtUtc { get; set; } = DateTime.UtcNow;
}

// ---------- DTOs ----------
public record AuditLogDto(
    Guid Id, Guid? TenantId, Guid? UserId, string? UserName, string? UserRole,
    string EntityName, string EntityId, string Action, string? OldValuesJson, string? NewValuesJson,
    string? IpAddress, DateTime CreatedAtUtc);

public record SubmitConsentDto([Required, MaxLength(20)] string Version, bool KvkkAccepted, bool MarketingAccepted);
public record MyConsentStatusDto(string RequiredVersion, bool KvkkAccepted, bool MarketingAccepted, DateTime? KvkkAcceptedAtUtc);
public record UserConsentSummaryDto(Guid UserId, string FullName, string Email, string Role, bool KvkkAccepted, string? KvkkVersion, DateTime? KvkkAcceptedAtUtc, bool MarketingAccepted, bool IsAnonymized);

// ---------- Service ----------
public class ComplianceService(AppDbContext db, ITenantContext tenant)
{
    public async Task<List<AuditLogDto>> ListAuditLogsAsync(Guid? userId, string? entityName, DateTime? from, DateTime? to, int limit)
    {
        var q = db.AuditLogs.AsQueryable();
        if (userId is { } uid) q = q.Where(x => x.UserId == uid);
        if (!string.IsNullOrWhiteSpace(entityName)) q = q.Where(x => x.EntityName == entityName.Trim());
        if (from is { } f) q = q.Where(x => x.CreatedAtUtc >= f);
        if (to is { } t) q = q.Where(x => x.CreatedAtUtc <= t);

        var rows = await q.OrderByDescending(x => x.CreatedAtUtc).Take(Math.Clamp(limit, 1, 200)).ToListAsync();
        var uIds = rows.Where(r => r.UserId != null).Select(r => r.UserId!.Value).Distinct().ToList();
        var names = await db.Users.IgnoreQueryFilters().Where(u => uIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName);

        return rows.Select(r => new AuditLogDto(
            r.Id, r.TenantId, r.UserId, r.UserId is { } id ? names.GetValueOrDefault(id) : null, r.UserRole,
            r.EntityName, r.EntityId, r.Action, r.OldValuesJson, r.NewValuesJson, r.IpAddress, r.CreatedAtUtc)).ToList();
    }

    public async Task<MyConsentStatusDto> GetMyConsentAsync()
    {
        if (tenant.IsSuperAdmin) return new(ConsentTypes.CurrentVersion, true, true, Utc.Now);
        var me = tenant.RequireUserId();
        var records = await db.ConsentRecords.Where(c => c.UserId == me && c.Version == ConsentTypes.CurrentVersion)
            .OrderByDescending(c => c.AcceptedAtUtc).ToListAsync();
        var kvkk = records.FirstOrDefault(r => r.ConsentType == ConsentTypes.Kvkk);
        var mkt = records.FirstOrDefault(r => r.ConsentType == ConsentTypes.Marketing);
        return new(ConsentTypes.CurrentVersion, kvkk?.Accepted == true, mkt?.Accepted == true, kvkk?.Accepted == true ? kvkk.AcceptedAtUtc : null);
    }

    public async Task<MyConsentStatusDto> SaveMyConsentAsync(SubmitConsentDto dto)
    {
        if (tenant.IsSuperAdmin) return new(ConsentTypes.CurrentVersion, true, true, Utc.Now);
        if (!dto.KvkkAccepted) throw AppException.BadRequest("Devam etmek için KVKK aydınlatma metnini onaylamanız gerekir.");

        var me = tenant.RequireUserId();
        var now = Utc.Now;
        var ver = dto.Version.Trim();
        var ip = tenant.IpAddress;

        db.ConsentRecords.Add(new ConsentRecord { UserId = me, ConsentType = ConsentTypes.Kvkk, Version = ver, Accepted = true, IpAddress = ip, AcceptedAtUtc = now });
        db.ConsentRecords.Add(new ConsentRecord { UserId = me, ConsentType = ConsentTypes.Marketing, Version = ver, Accepted = dto.MarketingAccepted, IpAddress = ip, AcceptedAtUtc = now });
        await db.SaveChangesAsync();
        return new(ConsentTypes.CurrentVersion, true, dto.MarketingAccepted, now);
    }

    public async Task<List<UserConsentSummaryDto>> ListConsentsAsync()
    {
        var users = await db.Users.Where(u => u.Role != Roles.SuperAdmin).OrderBy(u => u.Role).ThenBy(u => u.FullName).ToListAsync();
        var recs = await db.ConsentRecords.OrderByDescending(c => c.AcceptedAtUtc).ToListAsync();
        return users.Select(u =>
        {
            var ur = recs.Where(r => r.UserId == u.Id).ToList();
            var kvkk = ur.FirstOrDefault(r => r.ConsentType == ConsentTypes.Kvkk);
            var mkt = ur.FirstOrDefault(r => r.ConsentType == ConsentTypes.Marketing);
            return new UserConsentSummaryDto(u.Id, u.FullName, u.Email, u.Role,
                kvkk?.Accepted == true && kvkk.Version == ConsentTypes.CurrentVersion,
                kvkk?.Version, kvkk?.AcceptedAtUtc, mkt?.Accepted == true, u.IsAnonymized);
        }).ToList();
    }
}

// ---------- Controller ----------
[ApiController, Authorize, Route("api/v1/compliance")]
public class ComplianceController(ComplianceService svc) : ControllerBase
{
    [HttpGet("audit-logs"), Authorize(Roles = $"{Roles.SuperAdmin},{Roles.Director}")]
    public async Task<IActionResult> AuditLogs([FromQuery] Guid? userId, [FromQuery] string? entityName,
        [FromQuery] DateTime? from, [FromQuery] DateTime? to, [FromQuery] int limit = 100)
        => Ok(await svc.ListAuditLogsAsync(userId, entityName, from?.ToUniversalTime(), to?.ToUniversalTime(), limit));

    [HttpGet("consents/mine")] public async Task<IActionResult> MyConsents() => Ok(await svc.GetMyConsentAsync());
    [HttpPost("consents")] public async Task<IActionResult> SaveConsents(SubmitConsentDto dto) => Ok(await svc.SaveMyConsentAsync(dto));

    [HttpGet("consents"), Authorize(Roles = Roles.Director)]
    public async Task<IActionResult> ListConsents() => Ok(await svc.ListConsentsAsync());
}
