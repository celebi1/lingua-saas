using Lingua.Api.Common;

namespace Lingua.Api.Modules.Auth;

public class User : Entity
{
    /// <summary>NULL only for SuperAdmin.</summary>
    public Guid? TenantId { get; set; }
    public string Email { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public string FullName { get; set; } = "";
    public string? Phone { get; set; }
    public string PreferredLang { get; set; } = "TR";
    public string Role { get; set; } = Roles.Student;
    public bool IsActive { get; set; } = true;
    public bool IsAnonymized { get; set; }
    public DateTime? AnonymizedAtUtc { get; set; }
}

public class RefreshToken : Entity
{
    public Guid UserId { get; set; }
    public string TokenHash { get; set; } = "";
    public DateTime ExpiresAtUtc { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
    public Guid? ReplacedByTokenId { get; set; }
}

public class ParentStudent : TenantEntity
{
    public Guid ParentUserId { get; set; }
    public Guid StudentUserId { get; set; }
}
