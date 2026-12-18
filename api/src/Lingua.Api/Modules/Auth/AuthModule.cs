using System.ComponentModel.DataAnnotations;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Infrastructure.Notifications;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

namespace Lingua.Api.Modules.Auth;

// ---------- DTOs ----------
public record LoginDto([Required, EmailAddress] string Email, [Required] string Password);
public record RefreshRequestDto([Required] string RefreshToken);
public record UserDto(Guid Id, Guid? TenantId, string? TenantName, string Email, string FullName, string? Phone, string Role, string PreferredLang, bool IsActive,
    bool SmsOptIn = true, bool EmailOptIn = true, bool PushOptIn = true, DateTime? SmsConsentUpdatedAtUtc = null, bool MustChangePassword = false)
{
    public string? PhoneNumber => Phone;
}
public record AuthResponseDto(string AccessToken, string RefreshToken, DateTime ExpiresAtUtc, UserDto User, bool MustChangePassword = false);

public record CreateUserDto(
    [Required, EmailAddress, MaxLength(200)] string Email,
    [Required, MinLength(6), MaxLength(100)] string Password,
    [Required, MaxLength(150)] string FullName,
    [MaxLength(30)] string? Phone,
    [Required] string Role,
    Guid? TenantId,
    [MaxLength(30)] string? PhoneNumber = null,
    bool? SmsOptIn = null,
    bool? EmailOptIn = null,
    bool? PushOptIn = null);
public record LinkParentStudentDto([Required] Guid ParentUserId, [Required] Guid StudentUserId);
public record ChildDto(Guid Id, string FullName, string Email);
public record ToggleActiveDto(bool IsActive);
public record ChangePasswordDto([Required] string CurrentPassword, [Required, MinLength(6), MaxLength(100)] string NewPassword);
public record ForgotPasswordDto([Required, EmailAddress] string Email);
public record ForgotPasswordResponseDto(string Message, bool SentViaEmail);
public record ResetPasswordDto([Required, EmailAddress] string Email, [Required, StringLength(6, MinimumLength = 6)] string Code, [Required, MinLength(6), MaxLength(100)] string NewPassword);
public enum ResetPasswordMode { TemporaryPassword, ResetToUsername, GenerateResetCode }
public record AdminResetPasswordDto([MaxLength(100)] string? NewPassword, ResetPasswordMode Mode = ResetPasswordMode.TemporaryPassword, bool MustChangePassword = true);
public record AdminResetPasswordResponseDto(ResetPasswordMode Mode, string? TemporaryPassword, string? ResetCode, DateTime? ExpiresAtUtc, bool MustChangePassword, string Message);
public record PendingResetCodeDto(Guid UserId, string FullName, string Email, string Code, DateTime ExpiresAtUtc);
public record UpdateUserDto(
    [Required, MaxLength(150)] string FullName,
    [Required, EmailAddress, MaxLength(200)] string Email,
    [MaxLength(30)] string? Phone,
    [Required] string Role,
    bool IsActive,
    [MaxLength(30)] string? PhoneNumber = null,
    bool? SmsOptIn = null,
    bool? EmailOptIn = null,
    bool? PushOptIn = null);

public record UpdatePreferencesDto([MaxLength(30)] string? PhoneNumber, bool SmsOptIn, bool EmailOptIn, bool PushOptIn);

// ---------- Service ----------
public class AuthService(AppDbContext db, ITenantContext tenant, IConfiguration cfg, IEmailProvider emailProvider)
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
            u.Email, u.FullName, u.Phone, u.Role, u.PreferredLang, u.IsActive, u.SmsOptIn, u.EmailOptIn, u.PushOptIn, u.SmsConsentUpdatedAtUtc, u.MustChangePassword)).ToList();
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

        var resolvedPhone = PhoneHelper.NormalizeTr(string.IsNullOrWhiteSpace(dto.Phone) ? dto.PhoneNumber : dto.Phone);
        var user = new User
        {
            TenantId = targetTenant, Email = email, FullName = dto.FullName.Trim(),
            Phone = resolvedPhone, Role = dto.Role, IsActive = true,
            SmsOptIn = dto.SmsOptIn ?? true, EmailOptIn = dto.EmailOptIn ?? true, PushOptIn = dto.PushOptIn ?? true,
            SmsConsentUpdatedAtUtc = dto.SmsOptIn.HasValue ? Utc.Now : null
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

        await RevokeAllTokensAsync(user.Id);
        var devices = await db.UserDeviceTokens.IgnoreQueryFilters().Where(d => d.UserId == user.Id).ToListAsync();
        db.UserDeviceTokens.RemoveRange(devices);

        await db.SaveChangesAsync();
    }

    public async Task<UserDto> UpdateUserAsync(Guid id, UpdateUserDto dto)
    {
        IQueryable<User> q = tenant.IsSuperAdmin ? db.Users.IgnoreQueryFilters() : db.Users;
        var user = await q.FirstOrDefaultAsync(u => u.Id == id) ?? throw AppException.NotFound("Kullanıcı");
        if (!tenant.IsSuperAdmin && user.Role is Roles.SuperAdmin or Roles.Director)
            throw AppException.Forbidden("Bu kullanıcıyı düzenleyemezsiniz.");
        if (user.IsAnonymized) throw AppException.Conflict("Anonimleştirilmiş kullanıcı düzenlenemez.");

        var validRoles = tenant.IsSuperAdmin
            ? new[] { Roles.SuperAdmin, Roles.Director, Roles.Teacher, Roles.Student, Roles.Parent }
            : [Roles.Teacher, Roles.Student, Roles.Parent];
        if (!validRoles.Contains(dto.Role)) throw AppException.Forbidden("Bu rolü atayamazsınız.");

        var email = dto.Email.Trim().ToLowerInvariant();
        if (email != user.Email.ToLowerInvariant() &&
            await db.Users.IgnoreQueryFilters().AnyAsync(u => u.Id != id && u.Email.ToLower() == email))
            throw AppException.Conflict("Bu e-posta adresi zaten başka bir kullanıcı tarafından kullanılıyor.");

        // Quota check when activating or switching role into Student/Teacher.
        if (user.TenantId is { } tid && dto.IsActive && (!user.IsActive || user.Role != dto.Role))
        {
            var t = await db.Tenants.FirstOrDefaultAsync(x => x.Id == tid);
            if (t is not null && dto.Role == Roles.Student)
            {
                var count = await db.Users.IgnoreQueryFilters().CountAsync(u => u.TenantId == tid && u.Id != id && u.Role == Roles.Student && u.IsActive);
                if (count >= t.MaxStudents) throw AppException.Conflict($"Öğrenci kotası doldu ({t.MaxStudents}).");
            }
            else if (t is not null && dto.Role == Roles.Teacher)
            {
                var count = await db.Users.IgnoreQueryFilters().CountAsync(u => u.TenantId == tid && u.Id != id && u.Role == Roles.Teacher && u.IsActive);
                if (count >= t.MaxTeachers) throw AppException.Conflict($"Öğretmen kotası doldu ({t.MaxTeachers}).");
            }
        }

        var resolvedPhone = PhoneHelper.NormalizeTr(dto.PhoneNumber is not null ? dto.PhoneNumber : dto.Phone);
        user.FullName = dto.FullName.Trim();
        user.Email = email;
        user.Phone = resolvedPhone;
        user.Role = dto.Role;
        user.IsActive = dto.IsActive;
        if (dto.SmsOptIn is { } so && so != user.SmsOptIn) { user.SmsOptIn = so; user.SmsConsentUpdatedAtUtc = Utc.Now; }
        if (dto.EmailOptIn is { } eo) user.EmailOptIn = eo;
        if (dto.PushOptIn is { } po) user.PushOptIn = po;
        if (!dto.IsActive) await RevokeAllTokensAsync(user.Id);
        await db.SaveChangesAsync();
        return await ToDtoAsync(user);
    }

    public async Task<UserDto> UpdateMyPreferencesAsync(UpdatePreferencesDto dto)
    {
        var me = tenant.RequireUserId();
        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == me) ?? throw AppException.NotFound("Kullanıcı");
        if (dto.PhoneNumber is not null) user.Phone = PhoneHelper.NormalizeTr(dto.PhoneNumber);
        if (dto.SmsOptIn != user.SmsOptIn) { user.SmsOptIn = dto.SmsOptIn; user.SmsConsentUpdatedAtUtc = Utc.Now; }
        user.EmailOptIn = dto.EmailOptIn;
        user.PushOptIn = dto.PushOptIn;
        await db.SaveChangesAsync();
        return await ToDtoAsync(user);
    }

    public async Task ChangePasswordAsync(ChangePasswordDto dto)
    {
        var me = tenant.RequireUserId();
        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == me) ?? throw AppException.NotFound("Kullanıcı");
        if (Hasher.VerifyHashedPassword(user, user.PasswordHash, dto.CurrentPassword) == PasswordVerificationResult.Failed)
            throw AppException.BadRequest("Mevcut şifreniz hatalı.");
        user.PasswordHash = Hasher.HashPassword(user, dto.NewPassword);
        user.MustChangePassword = false;
        await RevokeAllTokensAsync(user.Id);
        await db.SaveChangesAsync();
    }

    public async Task<ForgotPasswordResponseDto> ForgotPasswordAsync(ForgotPasswordDto dto, CancellationToken ct)
    {
        var email = dto.Email.Trim().ToLowerInvariant();
        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Email.ToLower() == email && u.IsActive && !u.IsAnonymized, ct);
        if (user is null)
            return new("E-posta adresi sistemde kayıtlıysa 6 haneli sıfırlama kodu oluşturuldu (15 dk geçerlidir).", false);

        var code = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
        var expires = Utc.Now.AddMinutes(15);
        var sent = false;
        try
        {
            var outcome = await emailProvider.SendAsync(user.Email, "Lingua Şifre Sıfırlama Kodu",
                $"Merhaba {user.FullName},\n\nŞifre sıfırlama kodunuz: {code}\nBu kod 15 dakika boyunca geçerlidir.", ct);
            sent = outcome.Status == "Sent";
        }
        catch { sent = false; }

        db.PasswordResetCodes.Add(new PasswordResetCode
        {
            UserId = user.Id, TenantId = user.TenantId, CodeHash = Sha256(code),
            PlainCodeForDirector = sent ? null : code, EmailSent = sent, ExpiresAtUtc = expires
        });
        await db.SaveChangesAsync(ct);

        return sent
            ? new("6 haneli sıfırlama kodu e-posta adresinize gönderildi (15 dk geçerlidir).", true)
            : new("E-posta servisi aktif olmadığı için sıfırlama kodunuz oluşturuldu. Lütfen kurum yöneticinizden 6 haneli kodu isteyin (15 dk geçerlidir).", false);
    }

    public async Task ResetPasswordAsync(ResetPasswordDto dto)
    {
        var email = dto.Email.Trim().ToLowerInvariant();
        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Email.ToLower() == email && u.IsActive && !u.IsAnonymized)
            ?? throw AppException.BadRequest("E-posta veya kod hatalı.");
        var hash = Sha256(dto.Code.Trim());
        var now = Utc.Now;
        var entry = await db.PasswordResetCodes
            .Where(c => c.UserId == user.Id && c.CodeHash == hash && c.UsedAtUtc == null && c.ExpiresAtUtc > now)
            .OrderByDescending(c => c.CreatedAtUtc)
            .FirstOrDefaultAsync()
            ?? throw AppException.BadRequest("Kod geçersiz veya süresi dolmuş.");

        entry.UsedAtUtc = now;
        entry.PlainCodeForDirector = null;
        user.PasswordHash = Hasher.HashPassword(user, dto.NewPassword);
        user.MustChangePassword = false;
        await RevokeAllTokensAsync(user.Id);
        await db.SaveChangesAsync();
    }

    public async Task<AdminResetPasswordResponseDto> AdminResetPasswordAsync(Guid id, AdminResetPasswordDto dto)
    {
        IQueryable<User> q = tenant.IsSuperAdmin ? db.Users.IgnoreQueryFilters() : db.Users;
        var user = await q.FirstOrDefaultAsync(u => u.Id == id) ?? throw AppException.NotFound("Kullanıcı");
        if (!tenant.IsSuperAdmin && user.Role is Roles.SuperAdmin or Roles.Director)
            throw AppException.Forbidden("Bu kullanıcının şifresini sıfırlayamazsınız.");
        if (user.IsAnonymized) throw AppException.Conflict("Anonimleştirilmiş kullanıcının şifresi sıfırlanamaz.");

        if (dto.Mode == ResetPasswordMode.GenerateResetCode)
        {
            var code = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
            var expires = Utc.Now.AddMinutes(30);
            db.PasswordResetCodes.Add(new PasswordResetCode
            {
                UserId = user.Id, TenantId = user.TenantId, CodeHash = Sha256(code),
                PlainCodeForDirector = code, EmailSent = false, ExpiresAtUtc = expires
            });
            await db.SaveChangesAsync();
            return new(dto.Mode, null, code, expires, false, "30 dakika geçerli 6 haneli tek kullanımlık sıfırlama kodu oluşturuldu.");
        }

        if (dto.Mode == ResetPasswordMode.ResetToUsername)
        {
            user.PasswordHash = Hasher.HashPassword(user, user.Email.ToLowerInvariant());
            user.MustChangePassword = true;
            await RevokeAllTokensAsync(user.Id);
            await db.SaveChangesAsync();
            return new(dto.Mode, user.Email.ToLowerInvariant(), null, null, true, "Şifre kullanıcının kendi e-posta adresi olarak sıfırlandı. İlk girişte yeni şifre belirlemesi istenecek.");
        }

        var trimmed = dto.NewPassword?.Trim();
        if (!string.IsNullOrEmpty(trimmed) && trimmed.Length < 6)
            throw AppException.BadRequest("Yeni şifre en az 6 karakter olmalıdır.");
        var pwd = string.IsNullOrEmpty(trimmed) ? GenerateTempPassword() : trimmed;
        user.PasswordHash = Hasher.HashPassword(user, pwd);
        user.MustChangePassword = dto.MustChangePassword;
        await RevokeAllTokensAsync(user.Id);
        await db.SaveChangesAsync();
        return new(dto.Mode, pwd, null, null, dto.MustChangePassword, "Geçici şifre atandı.");
    }

    public async Task<List<PendingResetCodeDto>> ListPendingResetCodesAsync()
    {
        var now = Utc.Now;
        IQueryable<PasswordResetCode> q = db.PasswordResetCodes.Where(c => !c.EmailSent && c.UsedAtUtc == null && c.ExpiresAtUtc > now && c.PlainCodeForDirector != null);
        if (!tenant.IsSuperAdmin) q = q.Where(c => c.TenantId == tenant.TenantId);
        return await (from c in q.OrderByDescending(x => x.CreatedAtUtc)
                      join u in db.Users.IgnoreQueryFilters() on c.UserId equals u.Id
                      select new PendingResetCodeDto(u.Id, u.FullName, u.Email, c.PlainCodeForDirector!, c.ExpiresAtUtc)).ToListAsync();
    }

    private async Task RevokeAllTokensAsync(Guid userId)
    {
        var now = Utc.Now;
        var tokens = await db.RefreshTokens.Where(t => t.UserId == userId && t.RevokedAtUtc == null).ToListAsync();
        foreach (var t in tokens) t.RevokedAtUtc = now;
    }

    private static string GenerateTempPassword()
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$";
        var arr = new char[10];
        for (var i = 0; i < arr.Length; i++) arr[i] = chars[RandomNumberGenerator.GetInt32(chars.Length)];
        return new string(arr);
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

        return (new AuthResponseDto(access, rawRefresh, expires, await ToDtoAsync(user), user.MustChangePassword), entity);
    }

    private async Task<UserDto> ToDtoAsync(User u)
    {
        var tName = u.TenantId is { } tid ? await db.Tenants.Where(t => t.Id == tid).Select(t => t.Name).FirstOrDefaultAsync() : null;
        return new(u.Id, u.TenantId, tName, u.Email, u.FullName, u.Phone, u.Role, u.PreferredLang, u.IsActive,
            u.SmsOptIn, u.EmailOptIn, u.PushOptIn, u.SmsConsentUpdatedAtUtc, u.MustChangePassword);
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
    [HttpPut("me/preferences"), Authorize] public async Task<IActionResult> UpdatePreferences(UpdatePreferencesDto dto) => Ok(await auth.UpdateMyPreferencesAsync(dto));
    [HttpPost("change-password"), Authorize] public async Task<IActionResult> ChangePassword(ChangePasswordDto dto) { await auth.ChangePasswordAsync(dto); return NoContent(); }
    [HttpPost("forgot-password"), AllowAnonymous] public async Task<IActionResult> ForgotPassword(ForgotPasswordDto dto, CancellationToken ct) => Ok(await auth.ForgotPasswordAsync(dto, ct));
    [HttpPost("reset-password"), AllowAnonymous] public async Task<IActionResult> ResetPassword(ResetPasswordDto dto) { await auth.ResetPasswordAsync(dto); return NoContent(); }
}

[ApiController, Authorize, Route("api/v1/users")]
public class UsersController(AuthService auth) : ControllerBase
{
    [HttpGet, Authorize(Roles = $"{Roles.SuperAdmin},{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> List([FromQuery] string? role, [FromQuery] Guid? tenantId) => Ok(await auth.ListUsersAsync(role, tenantId));

    [HttpPost, Authorize(Roles = $"{Roles.SuperAdmin},{Roles.Director}")]
    public async Task<IActionResult> Create(CreateUserDto dto) => Ok(await auth.CreateUserAsync(dto));

    [HttpPut("{id:guid}"), Authorize(Roles = $"{Roles.SuperAdmin},{Roles.Director}")]
    public async Task<IActionResult> Update(Guid id, UpdateUserDto dto) => Ok(await auth.UpdateUserAsync(id, dto));

    [HttpPost("{id:guid}/reset-password"), Authorize(Roles = $"{Roles.SuperAdmin},{Roles.Director}")]
    public async Task<IActionResult> AdminResetPassword(Guid id, AdminResetPasswordDto dto) => Ok(await auth.AdminResetPasswordAsync(id, dto));

    [HttpGet("reset-codes"), Authorize(Roles = $"{Roles.SuperAdmin},{Roles.Director}")]
    public async Task<IActionResult> PendingResetCodes() => Ok(await auth.ListPendingResetCodesAsync());

    [HttpPatch("{id:guid}/active"), Authorize(Roles = $"{Roles.SuperAdmin},{Roles.Director}")]
    public async Task<IActionResult> ToggleActive(Guid id, ToggleActiveDto dto) { await auth.ToggleActiveAsync(id, dto.IsActive); return NoContent(); }

    [HttpPost("{id:guid}/anonymize"), Authorize(Roles = $"{Roles.SuperAdmin},{Roles.Director}")]
    public async Task<IActionResult> Anonymize(Guid id) { await auth.AnonymizeUserAsync(id); return NoContent(); }

    [HttpPost("parent-student"), Authorize(Roles = Roles.Director)]
    public async Task<IActionResult> LinkParentStudent(LinkParentStudentDto dto) { await auth.LinkParentStudentAsync(dto); return NoContent(); }

    [HttpGet("my-children"), Authorize(Roles = Roles.Parent)]
    public async Task<IActionResult> MyChildren() => Ok(await auth.MyChildrenAsync());
}
