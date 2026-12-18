using System.Net;
using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;

namespace Lingua.Api.Common;

public static class Roles
{
    public const string SuperAdmin = "SuperAdmin";
    public const string Director = "Director";
    public const string Teacher = "Teacher";
    public const string Student = "Student";
    public const string Parent = "Parent";
}

public interface ITenantEntity { Guid TenantId { get; set; } }

public abstract class Entity
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public abstract class TenantEntity : Entity, ITenantEntity
{
    public Guid TenantId { get; set; }
}

/// <summary>UTC helpers. All persisted date/times are UTC.</summary>
public static class Utc
{
    public static DateTime Now => DateTime.UtcNow;
    public static DateTime From(DateTimeOffset value) => value.UtcDateTime;
    public static DateTime? From(DateTimeOffset? value) => value?.UtcDateTime;
}

public class AppException(HttpStatusCode status, string message) : Exception(message)
{
    public HttpStatusCode Status { get; } = status;
    public static AppException NotFound(string what) => new(HttpStatusCode.NotFound, $"{what} bulunamadı.");
    public static AppException Forbidden(string msg = "Bu işlem için yetkiniz yok.") => new(HttpStatusCode.Forbidden, msg);
    public static AppException BadRequest(string msg) => new(HttpStatusCode.BadRequest, msg);
    public static AppException Conflict(string msg) => new(HttpStatusCode.Conflict, msg);
}

public class ExceptionMiddleware(RequestDelegate next, ILogger<ExceptionMiddleware> logger)
{
    public async Task Invoke(HttpContext ctx)
    {
        try { await next(ctx); }
        catch (AppException ex)
        {
            await Write(ctx, (int)ex.Status, ex.Message);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Unhandled exception");
            await Write(ctx, 500, "Beklenmeyen bir hata oluştu.");
        }
    }

    private static Task Write(HttpContext ctx, int status, string detail)
    {
        ctx.Response.StatusCode = status;
        return ctx.Response.WriteAsJsonAsync(new ProblemDetails { Status = status, Title = detail, Detail = detail });
    }
}

public interface ITenantContext
{
    Guid? TenantId { get; }
    Guid? UserId { get; }
    string? Role { get; }
    string? IpAddress { get; }
    bool IsSuperAdmin { get; }
    bool IsInRole(params string[] roles);
    Guid RequireTenantId();
    Guid RequireUserId();
}

/// <summary>For code running outside a normal HTTP request (SignalR hub calls, Hangfire jobs): sets the ambient identity.</summary>
public interface ITenantContextSetter
{
    void Use(ClaimsPrincipal principal);
    /// <summary>Background jobs carry the tenant as a job parameter and establish context before running.</summary>
    void Use(Guid tenantId, string role = "System");
}

/// <summary>Reads tenant/user from JWT claims (tenant_id, sub, role). Client-supplied TenantId is never trusted.</summary>
public class TenantContext(IHttpContextAccessor accessor) : ITenantContext, ITenantContextSetter
{
    private ClaimsPrincipal? _override;
    private ClaimsPrincipal? User => _override ?? accessor.HttpContext?.User;

    public void Use(ClaimsPrincipal principal) => _override = principal;
    public void Use(Guid tenantId, string role = "System") =>
        _override = new ClaimsPrincipal(new ClaimsIdentity([new Claim("tenant_id", tenantId.ToString()), new Claim("role", role)], "job"));

    public Guid? TenantId => Guid.TryParse(User?.FindFirstValue("tenant_id"), out var g) ? g : null;
    public Guid? UserId => Guid.TryParse(User?.FindFirstValue("sub"), out var g) ? g : null;
    public string? Role => User?.FindFirstValue("role");
    public string? IpAddress => accessor.HttpContext?.Connection.RemoteIpAddress?.ToString();
    public bool IsSuperAdmin => Role == Roles.SuperAdmin;
    public bool IsInRole(params string[] roles) => Role is not null && roles.Contains(Role);
    public Guid RequireTenantId() => TenantId ?? throw AppException.Forbidden("Kurum bağlamı bulunamadı.");
    public Guid RequireUserId() => UserId ?? throw AppException.Forbidden("Kullanıcı bulunamadı.");
}
