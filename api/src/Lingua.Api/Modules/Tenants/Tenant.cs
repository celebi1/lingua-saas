using Lingua.Api.Common;

namespace Lingua.Api.Modules.Tenants;

public class Tenant : Entity
{
    public string Name { get; set; } = "";
    public string Slug { get; set; } = "";
    public bool IsActive { get; set; } = true;
    public int SmsCredit { get; set; }
    public string? SmsSettingsJson { get; set; }

    // White-label branding
    public string? LogoUrl { get; set; }
    public string PrimaryColorHex { get; set; } = "#4F46E5";

    // Plan & quotas
    public string PlanName { get; set; } = "Starter";
    public int MaxStudents { get; set; } = 50;
    public int MaxTeachers { get; set; } = 10;
    public int MonthlySmsQuota { get; set; } = 500;
    public int UsedSmsThisMonth { get; set; }
    public string? SmsQuotaResetMonth { get; set; }
    public DateTime? SubscriptionEndsAtUtc { get; set; }
    public bool WeeklyDigestEnabled { get; set; } = true;
}
