using System.ComponentModel.DataAnnotations;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

namespace Lingua.Api.Modules.Auth;

// ---------- DTOs ----------
public record LoginDto([Required, EmailAddress] string Email, [Required] string Password);
public record RefreshRequestDto([Required] string RefreshToken);
public record UserDto(Guid Id, Guid? TenantId, string? TenantName, string Email, string FullName, string? Phone, string Role, string PreferredLang, bool IsActive);
public record AuthResponseDto(string AccessToken, string RefreshToken, DateTime ExpiresAtUtc, UserDto User);

public record CreateUserDto(
    [Required, EmailAddress, MaxLength(200)] string Email,
    [Required, MinLength(6), MaxLength(100)] string Password,
    [Required, MaxLength(150)] string FullName,
    [MaxLength(30)] string? Phone,
    [Required] string Role,
    Guid? TenantId);
public record LinkParentStudentDto([Required] Guid ParentUserId, [Required] Guid StudentUserId);
public record ChildDto(Guid Id, string FullName, string Email);
public record ToggleActiveDto(bool IsActive);

// ---------- Service ----------
public class AuthService(AppDbContext db, ITenantContext tenant, IConfiguration cfg)
{
    private static readonly PasswordHasher<User> Hasher = new();
    private const int AccessMinutes = 60;
    private const int RefreshDays = 14;

    public static string HashPassword(User user, string password) => Hasher.HashPassword(user, password);

    public async Task<AuthResponseDto> LoginAsync(LoginDto dto)
    {
        var email = dto.Email.Trim().ToLowerInvariant();
        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Email.ToLower() == email)
            ?? throw AppException.BadRequest("E-posta veya şifre hatalı.");
        if (!user.IsActive) throw AppException.Forbidden("Hesabınız pasif durumda.");

        var check = Hasher.VerifyHashedPassword(user, user.PasswordHash, dto.Password);
        if (check == PasswordVerificationResult.Failed) throw AppException.BadRequest("E-posta veya şifre hatalı.");

        return await IssueTokensAsync(user);
    }

    public async Task<AuthResponseDto> RefreshAsync(RefreshRequestDto dto)
    {
        var hash = Sha256(dto.RefreshToken.Trim());
        var existing = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash)
            ?? throw AppException.Forbidden("Geçersiz yenileme anahtarı.");
        if (existing.RevokedAtUtc is not null || existing.ExpiresAtUtc <= Utc.Now)
            throw AppException.Forbidden("Oturum süresi doldu, tekrar giriş yapın.");

        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == existing.UserId && u.IsActive)
            ?? throw AppException.Forbidden("Kullanıcı bulunamadı veya pasif.");

        var (resp, newEntity) = await IssueTokensInternalAsync(user);
        existing.RevokedAtUtc = Utc.Now;
        existing.ReplacedByTokenId = newEntity.Id;
        await db.SaveChangesAsync();
        return resp;
    }

    public async Task LogoutAsync(RefreshRequestDto dto)
    {
        var hash = Sha256(dto.RefreshToken.Trim());
        var existing = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash);
        if (existing is not null && existing.RevokedAtUtc is null)
        {
            existing.RevokedAtUtc = Utc.Now;
            await db.SaveChangesAsync();
        }
    }

    public async Task<UserDto> MeAsync()
    {
        var id = tenant.RequireUserId();
        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == id)
            ?? throw AppException.NotFound("Kullanıcı");
        return await ToDtoAsync(user);
    }

    public async Task<List<UserDto>> ListUsersAsync(string? role, Guid? tenantId)
    {
        IQueryable<User> q = tenant.IsSuperAdmin ? db.Users.IgnoreQueryFilters() : db.Users;
        if (tenant.IsSuperAdmin && tenantId is { } tid) q = q.Where(u => u.TenantId == tid);
        if (!string.IsNullOrWhiteSpace(role)) q = q.Where(u => u.Role == role);
        var users = await q.OrderBy(u => u.Role).ThenBy(u => u.FullName).ToListAsync();
        var tIds = users.Where(u => u.TenantId != null).Select(u => u.TenantId!.Value).Distinct().ToList();
        var tNames = await db.Tenants.Where(t => tIds.Contains(t.Id)).ToDictionaryAsync(t => t.Id, t => t.Name);
        return users.Select(u => new UserDto(u.Id, u.TenantId, u.TenantId is { } id && tNames.TryGetValue(id, out var n) ? n : null,
            u.Email, u.FullName, u.Phone, u.Role, u.PreferredLang, u.IsActive)).ToList();
    }

    public async Task<UserDto> CreateUserAsync(CreateUserDto dto)
    {
        var validRoles = tenant.IsSuperAdmin
            ? new[] { Roles.SuperAdmin, Roles.Director, Roles.Teacher, Roles.Student, Roles.Parent }
            : [Roles.Teacher, Roles.Student, Roles.Parent];
        if (!validRoles.Contains(dto.Role)) throw AppException.Forbidden("Bu rolde kullanıcı oluşturamazsınız.");

        Guid? targetTenant = dto.Role == Roles.SuperAdmin ? null
            : tenant.IsSuperAdmin ? (dto.TenantId ?? throw AppException.BadRequest("TenantId zorunludur."))
            : tenant.RequireTenantId();

        if (targetTenant is { } tid)
        {
            var t = await db.Tenants.FirstOrDefaultAsync(x => x.Id == tid) ?? throw AppException.NotFound("Kurum");
            if (!t.IsActive) throw AppException.Forbidden("Kurum pasif durumda.");
            if (t.SubscriptionEndsAtUtc is { } ends && ends < Utc.Now && !tenant.IsSuperAdmin)
                throw AppException.Forbidden("Kurumun abonelik süresi dolmuş. Yeni kullanıcı eklenemez.");

            if (dto.Role == Roles.Student)
            {
                var count = await db.Users.IgnoreQueryFilters().CountAsync(u => u.TenantId == tid && u.Role == Roles.Student && u.IsActive);
                if (count >= t.MaxStudents)
                    throw AppException.Conflict($"Öğrenci kotası doldu ({t.MaxStudents}). Yeni öğrenci eklemek için paketinizi yükseltin.");
            }
            else if (dto.Role == Roles.Teacher)
            {
                var count = await db.Users.IgnoreQueryFilters().CountAsync(u => u.TenantId == tid && u.Role == Roles.Teacher && u.IsActive);
                if (count >= t.MaxTeachers)
                    throw AppException.Conflict($"Öğretmen kotası doldu ({t.MaxTeachers}). Yeni öğretmen eklemek için paketinizi yükseltin.");
            }
        }

        var email = dto.Email.Trim().ToLowerInvariant();
        if (await db.Users.IgnoreQueryFilters().AnyAsync(u => u.Email.ToLower() == email))
            throw AppException.Conflict("Bu e-posta adresi zaten kayıtlı.");

        var user = new User
        {
            TenantId = targetTenant, Email = email, FullName = dto.FullName.Trim(),
            Phone = dto.Phone?.Trim(), Role = dto.Role, IsActive = true
        };
        user.PasswordHash = Hasher.HashPassword(user, dto.Password);
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return await ToDtoAsync(user);
    }

    public async Task ToggleActiveAsync(Guid id, bool isActive)
    {
        IQueryable<User> q = tenant.IsSuperAdmin ? db.Users.IgnoreQueryFilters() : db.Users;
        var user = await q.FirstOrDefaultAsync(u => u.Id == id) ?? throw AppException.NotFound("Kullanıcı");
        if (!tenant.IsSuperAdmin && user.Role is Roles.SuperAdmin or Roles.Director)
            throw AppException.Forbidden("Bu kullanıcının durumunu değiştiremezsiniz.");
        user.IsActive = isActive;
        await db.SaveChangesAsync();
    }

    /// <summary>KVKK-compliant soft-delete / anonymization. Preserves finance & attendance statistics.</summary>
    public async Task AnonymizeUserAsync(Guid id)
    {
        IQueryable<User> q = tenant.IsSuperAdmin ? db.Users.IgnoreQueryFilters() : db.Users;
        var user = await q.FirstOrDefaultAsync(u => u.Id == id) ?? throw AppException.NotFound("Kullanıcı");
        if (user.Role is Roles.SuperAdmin or Roles.Director && !tenant.IsSuperAdmin)
            throw AppException.Forbidden("Bu kullanıcı anonimleştirilemez.");
        if (user.IsAnonymized) return;

        var code = user.Id.ToString("N")[..6].ToUpperInvariant();
        user.FullName = $"Anonim {user.Role} #{code}";
        user.Email = $"anon-{user.Id:N}@anonymized.local";
        user.Phone = null;
        user.PasswordHash = "";
        user.IsActive = false;
        user.IsAnonymized = true;
        user.AnonymizedAtUtc = Utc.Now;

        var tokens = await db.RefreshTokens.Where(t => t.UserId == user.Id && t.RevokedAtUtc == null).ToListAsync();
        foreach (var t in tokens) t.RevokedAtUtc = Utc.Now;
        var devices = await db.UserDeviceTokens.IgnoreQueryFilters().Where(d => d.UserId == user.Id).ToListAsync();
        db.UserDeviceTokens.RemoveRange(devices);

        await db.SaveChangesAsync();
    }

    public async Task LinkParentStudentAsync(LinkParentStudentDto dto)
    {
        var tid = tenant.RequireTenantId();
        var parentOk = await db.Users.AnyAsync(u => u.Id == dto.ParentUserId && u.Role == Roles.Parent && u.TenantId == tid);
        var studentOk = await db.Users.AnyAsync(u => u.Id == dto.StudentUserId && u.Role == Roles.Student && u.TenantId == tid);
        if (!parentOk || !studentOk) throw AppException.BadRequest("Geçerli veli ve öğrenci seçin.");
        if (await db.ParentStudents.AnyAsync(x => x.ParentUserId == dto.ParentUserId && x.StudentUserId == dto.StudentUserId)) return;
        db.ParentStudents.Add(new ParentStudent { ParentUserId = dto.ParentUserId, StudentUserId = dto.StudentUserId });
        await db.SaveChangesAsync();
    }

    public Task<List<ChildDto>> MyChildrenAsync()
    {
        var me = tenant.RequireUserId();
        return (from ps in db.ParentStudents
                where ps.ParentUserId == me
                join u in db.Users on ps.StudentUserId equals u.Id
                orderby u.FullName
                select new ChildDto(u.Id, u.FullName, u.Email)).ToListAsync();
    }

    private async Task<AuthResponseDto> IssueTokensAsync(User user)
    {
        var (resp, _) = await IssueTokensInternalAsync(user);
        await db.SaveChangesAsync();
        return resp;
    }

    private async Task<(AuthResponseDto, RefreshToken)> IssueTokensInternalAsync(User user)
    {
        var jwt = cfg.GetSection("Jwt");
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt["Key"]!));
        var now = Utc.Now;
        var expires = now.AddMinutes(AccessMinutes);

        var claims = new List<Claim>
        {
            new("sub", user.Id.ToString()),
            new("email", user.Email),
            new("role", user.Role)
        };
        if (user.TenantId is { } tid) claims.Add(new("tenant_id", tid.ToString()));

        var token = new JwtSecurityToken(jwt["Issuer"], jwt["Audience"], claims, now, expires, new SigningCredentials(key, SecurityAlgorithms.HmacSha256));
        var access = new JwtSecurityTokenHandler().WriteToken(token);

        var rawRefresh = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48));
        var entity = new RefreshToken { UserId = user.Id, TokenHash = Sha256(rawRefresh), ExpiresAtUtc = now.AddDays(RefreshDays) };
        db.RefreshTokens.Add(entity);

        return (new AuthResponseDto(access, rawRefresh, expires, await ToDtoAsync(user)), entity);
    }

    private async Task<UserDto> ToDtoAsync(User u)
    {
        var tName = u.TenantId is { } tid ? await db.Tenants.Where(t => t.Id == tid).Select(t => t.Name).FirstOrDefaultAsync() : null;
        return new(u.Id, u.TenantId, tName, u.Email, u.FullName, u.Phone, u.Role, u.PreferredLang, u.IsActive);
    }

    private static string Sha256(string input) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(input)));
}

// ---------- Controllers ----------
[ApiController, Route("api/v1/auth")]
public class AuthController(AuthService auth) : ControllerBase
{
    [HttpPost("login")] public async Task<IActionResult> Login(LoginDto dto) => Ok(await auth.LoginAsync(dto));
    [HttpPost("refresh")] public async Task<IActionResult> Refresh(RefreshRequestDto dto) => Ok(await auth.RefreshAsync(dto));
    [HttpPost("logout")] public async Task<IActionResult> Logout(RefreshRequestDto dto) { await auth.LogoutAsync(dto); return NoContent(); }
    [HttpGet("me"), Authorize] public async Task<IActionResult> Me() => Ok(await auth.MeAsync());
}

[ApiController, Authorize, Route("api/v1/users")]
public class UsersController(AuthService auth) : ControllerBase
{
    [HttpGet, Authorize(Roles = $"{Roles.SuperAdmin},{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> List([FromQuery] string? role, [FromQuery] Guid? tenantId) => Ok(await auth.ListUsersAsync(role, tenantId));

    [HttpPost, Authorize(Roles = $"{Roles.SuperAdmin},{Roles.Director}")]
    public async Task<IActionResult> Create(CreateUserDto dto) => Ok(await auth.CreateUserAsync(dto));

    [HttpPatch("{id:guid}/active"), Authorize(Roles = $"{Roles.SuperAdmin},{Roles.Director}")]
    public async Task<IActionResult> ToggleActive(Guid id, ToggleActiveDto dto) { await auth.ToggleActiveAsync(id, dto.IsActive); return NoContent(); }

    [HttpPost("{id:guid}/anonymize"), Authorize(Roles = $"{Roles.SuperAdmin},{Roles.Director}")]
    public async Task<IActionResult> Anonymize(Guid id) { await auth.AnonymizeUserAsync(id); return NoContent(); }

    [HttpPost("parent-student"), Authorize(Roles = Roles.Director)]
    public async Task<IActionResult> LinkParentStudent(LinkParentStudentDto dto) { await auth.LinkParentStudentAsync(dto); return NoContent(); }

    [HttpGet("my-children"), Authorize(Roles = Roles.Parent)]
    public async Task<IActionResult> MyChildren() => Ok(await auth.MyChildrenAsync());
}
