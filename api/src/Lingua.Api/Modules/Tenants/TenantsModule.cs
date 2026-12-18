using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Modules.Auth;
using Lingua.Api.Modules.Exams.Storage;
using Lingua.Api.Modules.Settings;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Tenants;

public record TenantDto(
    Guid Id, string Name, string Slug, bool IsActive, int SmsCredit, string? SmsSettingsJson, DateTime CreatedAtUtc,
    int UserCount, int ClassCount, int StudentCount, int TeacherCount,
    string? LogoUrl, string PrimaryColorHex, string PlanName,
    int MaxStudents, int MaxTeachers, int MonthlySmsQuota, int UsedSmsThisMonth, DateTime? SubscriptionEndsAtUtc, bool WeeklyDigestEnabled);

public record CreateTenantDto(
    [Required, MaxLength(150)] string Name,
    [Required, MaxLength(100)] string Slug,
    int InitialSmsCredit = 0,
    [EmailAddress] string? DirectorEmail = null,
    [MinLength(6)] string? DirectorPassword = null,
    string? DirectorFullName = null,
    string? PlanName = null,
    int MaxStudents = 50,
    int MaxTeachers = 10,
    int MonthlySmsQuota = 500);

public record UpdateTenantDto([Required, MaxLength(150)] string Name, bool IsActive);
public record UpdateSmsDto([Range(0, 10_000_000)] int SmsCredit, string? SmsSettingsJson);
public record UpdatePlanDto(
    [Required, MaxLength(60)] string PlanName,
    [Range(0, 100_000)] int MaxStudents,
    [Range(0, 10_000)] int MaxTeachers,
    [Range(0, 10_000_000)] int MonthlySmsQuota,
    DateTimeOffset? SubscriptionEndsAt);

public record BrandingDto(
    Guid? TenantId, string Name, string? LogoUrl, string PrimaryColorHex,
    string PlanName, int MaxStudents, int MaxTeachers, int MonthlySmsQuota, int UsedSmsThisMonth, DateTime? SubscriptionEndsAtUtc, bool WeeklyDigestEnabled);

public record UpdateBrandingDto([MaxLength(500)] string? LogoUrl, [MaxLength(7)] string? PrimaryColorHex, bool? WeeklyDigestEnabled = null);

public partial class TenantService(AppDbContext db, ITenantContext tenantCtx, IFileStorageService storage)
{
    public const string DefaultColor = "#4F46E5";

    [GeneratedRegex("^#[0-9A-Fa-f]{6}$")]
    private static partial Regex HexColor();

    public async Task<List<TenantDto>> ListAsync()
    {
        var tenants = await db.Tenants.OrderByDescending(t => t.CreatedAtUtc).ToListAsync();
        var users = await db.Users.IgnoreQueryFilters().Where(u => u.TenantId != null)
            .Select(u => new { Tid = u.TenantId!.Value, u.Role }).ToListAsync();
        var classCounts = await db.Classes.IgnoreQueryFilters()
            .GroupBy(c => c.TenantId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count);
        return tenants.Select(t => Map(t, users.Where(u => u.Tid == t.Id).ToList(), classCounts.GetValueOrDefault(t.Id))).ToList();
    }

    public async Task<TenantDto> CreateAsync(CreateTenantDto dto)
    {
        var slug = dto.Slug.Trim().ToLowerInvariant();
        if (await db.Tenants.AnyAsync(t => t.Slug == slug)) throw AppException.Conflict("Bu slug zaten kullanılıyor.");

        var t = new Tenant
        {
            Name = dto.Name.Trim(), Slug = slug, SmsCredit = Math.Max(0, dto.InitialSmsCredit), IsActive = true,
            PlanName = string.IsNullOrWhiteSpace(dto.PlanName) ? "Starter" : dto.PlanName.Trim(),
            MaxStudents = Math.Max(0, dto.MaxStudents), MaxTeachers = Math.Max(0, dto.MaxTeachers),
            MonthlySmsQuota = Math.Max(0, dto.MonthlySmsQuota), PrimaryColorHex = DefaultColor
        };
        db.Tenants.Add(t);

        if (!string.IsNullOrWhiteSpace(dto.DirectorEmail) && !string.IsNullOrWhiteSpace(dto.DirectorPassword))
        {
            var email = dto.DirectorEmail.Trim().ToLowerInvariant();
            if (await db.Users.IgnoreQueryFilters().AnyAsync(u => u.Email.ToLower() == email))
                throw AppException.Conflict("Müdür e-postası zaten kayıtlı.");
            var dir = new User
            {
                TenantId = t.Id, Email = email, FullName = string.IsNullOrWhiteSpace(dto.DirectorFullName) ? $"{t.Name} Müdürü" : dto.DirectorFullName.Trim(),
                Role = Roles.Director, IsActive = true
            };
            dir.PasswordHash = AuthService.HashPassword(dir, dto.DirectorPassword);
            db.Users.Add(dir);
        }
        await db.SaveChangesAsync();
        await DefaultLanguageSeeder.EnsureForTenantAsync(db, t.Id);
        return (await ListAsync()).First(x => x.Id == t.Id);
    }

    public async Task<TenantDto> UpdateAsync(Guid id, UpdateTenantDto dto)
    {
        var t = await db.Tenants.FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("Kurum");
        t.Name = dto.Name.Trim();
        t.IsActive = dto.IsActive;
        await db.SaveChangesAsync();
        return (await ListAsync()).First(x => x.Id == id);
    }

    public async Task<TenantDto> UpdateSmsAsync(Guid id, UpdateSmsDto dto)
    {
        var t = await db.Tenants.FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("Kurum");
        t.SmsCredit = dto.SmsCredit;
        t.SmsSettingsJson = string.IsNullOrWhiteSpace(dto.SmsSettingsJson) ? null : dto.SmsSettingsJson;
        await db.SaveChangesAsync();
        return (await ListAsync()).First(x => x.Id == id);
    }

    public async Task<TenantDto> UpdatePlanAsync(Guid id, UpdatePlanDto dto)
    {
        var t = await db.Tenants.FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("Kurum");
        t.PlanName = dto.PlanName.Trim();
        t.MaxStudents = dto.MaxStudents;
        t.MaxTeachers = dto.MaxTeachers;
        t.MonthlySmsQuota = dto.MonthlySmsQuota;
        t.SubscriptionEndsAtUtc = Utc.From(dto.SubscriptionEndsAt);
        await db.SaveChangesAsync();
        return (await ListAsync()).First(x => x.Id == id);
    }

    public async Task<BrandingDto> GetCurrentBrandingAsync()
    {
        if (tenantCtx.TenantId is not { } tid)
            return new(null, "Lingua", null, DefaultColor, "Platform", 0, 0, 0, 0, null, true);
        var t = await db.Tenants.FirstOrDefaultAsync(x => x.Id == tid) ?? throw AppException.NotFound("Kurum");
        return ToBranding(t);
    }

    public async Task<BrandingDto> UpdateCurrentBrandingAsync(UpdateBrandingDto dto)
    {
        var tid = tenantCtx.RequireTenantId();
        var t = await db.Tenants.FirstOrDefaultAsync(x => x.Id == tid) ?? throw AppException.NotFound("Kurum");
        if (dto.LogoUrl is not null) t.LogoUrl = string.IsNullOrWhiteSpace(dto.LogoUrl) ? null : dto.LogoUrl.Trim();
        if (!string.IsNullOrWhiteSpace(dto.PrimaryColorHex))
        {
            var hex = dto.PrimaryColorHex.Trim().ToUpperInvariant();
            if (!HexColor().IsMatch(hex)) throw AppException.BadRequest("Renk kodu #RRGGBB biçiminde olmalıdır (örn. #4F46E5).");
            t.PrimaryColorHex = hex;
        }
        if (dto.WeeklyDigestEnabled is { } wd) t.WeeklyDigestEnabled = wd;
        await db.SaveChangesAsync();
        return ToBranding(t);
    }

    public async Task<BrandingDto> UploadCurrentLogoAsync(IFormFile file, CancellationToken ct)
    {
        if (file.Length == 0) throw AppException.BadRequest("Logo dosyası boş.");
        var tid = tenantCtx.RequireTenantId();
        var t = await db.Tenants.FirstOrDefaultAsync(x => x.Id == tid, ct) ?? throw AppException.NotFound("Kurum");
        await using var s = file.OpenReadStream();
        var url = await storage.SaveAsync(s, file.FileName, file.ContentType, "branding", ct);
        if (!string.IsNullOrWhiteSpace(t.LogoUrl)) await storage.DeleteAsync(t.LogoUrl, ct);
        t.LogoUrl = url;
        await db.SaveChangesAsync(ct);
        return ToBranding(t);
    }

    private static BrandingDto ToBranding(Tenant t) => new(
        t.Id, t.Name, t.LogoUrl, string.IsNullOrWhiteSpace(t.PrimaryColorHex) ? DefaultColor : t.PrimaryColorHex,
        t.PlanName, t.MaxStudents, t.MaxTeachers, t.MonthlySmsQuota, t.UsedSmsThisMonth, t.SubscriptionEndsAtUtc, t.WeeklyDigestEnabled);

    private static TenantDto Map<TUser>(Tenant t, List<TUser> users, int classes)
    {
        var roleProp = typeof(TUser).GetProperty("Role")!;
        var students = users.Count(u => (string)roleProp.GetValue(u)! == Roles.Student);
        var teachers = users.Count(u => (string)roleProp.GetValue(u)! == Roles.Teacher);
        return new(t.Id, t.Name, t.Slug, t.IsActive, t.SmsCredit, t.SmsSettingsJson, t.CreatedAtUtc,
            users.Count, classes, students, teachers,
            t.LogoUrl, string.IsNullOrWhiteSpace(t.PrimaryColorHex) ? DefaultColor : t.PrimaryColorHex,
            t.PlanName, t.MaxStudents, t.MaxTeachers, t.MonthlySmsQuota, t.UsedSmsThisMonth, t.SubscriptionEndsAtUtc, t.WeeklyDigestEnabled);
    }
}

[ApiController, Authorize, Route("api/v1/tenants")]
public class TenantsController(TenantService svc) : ControllerBase
{
    [HttpGet, Authorize(Roles = Roles.SuperAdmin)] public async Task<IActionResult> List() => Ok(await svc.ListAsync());
    [HttpPost, Authorize(Roles = Roles.SuperAdmin)] public async Task<IActionResult> Create(CreateTenantDto dto) => Ok(await svc.CreateAsync(dto));
    [HttpPut("{id:guid}"), Authorize(Roles = Roles.SuperAdmin)] public async Task<IActionResult> Update(Guid id, UpdateTenantDto dto) => Ok(await svc.UpdateAsync(id, dto));
    [HttpPut("{id:guid}/sms"), Authorize(Roles = Roles.SuperAdmin)] public async Task<IActionResult> UpdateSms(Guid id, UpdateSmsDto dto) => Ok(await svc.UpdateSmsAsync(id, dto));
    [HttpPut("{id:guid}/plan"), Authorize(Roles = Roles.SuperAdmin)] public async Task<IActionResult> UpdatePlan(Guid id, UpdatePlanDto dto) => Ok(await svc.UpdatePlanAsync(id, dto));

    [HttpGet("current/branding")] public async Task<IActionResult> GetBranding() => Ok(await svc.GetCurrentBrandingAsync());
    [HttpPut("current/branding"), Authorize(Roles = Roles.Director)] public async Task<IActionResult> UpdateBranding(UpdateBrandingDto dto) => Ok(await svc.UpdateCurrentBrandingAsync(dto));
    [HttpPost("current/logo"), Authorize(Roles = Roles.Director), Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadLogo(IFormFile file, CancellationToken ct) => Ok(await svc.UploadCurrentLogoAsync(file, ct));
}
