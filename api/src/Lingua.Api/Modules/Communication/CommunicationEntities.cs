using Lingua.Api.Common;

namespace Lingua.Api.Modules.Communication;

/// <summary>Every class has exactly one chat room; this holds its settings (auto-created with the class).</summary>
public class ClassChatSettings : TenantEntity
{
    public Guid ClassId { get; set; }
    /// <summary>Only Teacher and Director may write.</summary>
    public bool AnnouncementOnly { get; set; }
    /// <summary>UTC time of day. Students/parents cannot write during [Start, End); may wrap past midnight.</summary>
    public TimeOnly? QuietHoursStart { get; set; }
    public TimeOnly? QuietHoursEnd { get; set; }
}

public class ChatMessage : TenantEntity
{
    public Guid ClassId { get; set; }
    public Guid SenderId { get; set; }
    public string SenderRole { get; set; } = "";
    public string Body { get; set; } = "";
    public DateTime? DeletedAtUtc { get; set; }
    public Guid? DeletedBy { get; set; }
}

public enum AppointmentStatus { Requested, Approved, Rejected, Cancelled }

/// <summary>Bookable time block (e.g. 15/30 min) of a teacher or director. Times are UTC.</summary>
public class AvailabilitySlot : TenantEntity
{
    public Guid OwnerId { get; set; }
    public DateTime StartsAtUtc { get; set; }
    public DateTime EndsAtUtc { get; set; }
    public int SlotMinutes { get; set; }
}

public class Appointment : TenantEntity
{
    public Guid SlotId { get; set; }
    /// <summary>Teacher or Director.</summary>
    public Guid OwnerId { get; set; }
    public Guid ParentId { get; set; }
    public Guid StudentId { get; set; }
    public DateTime StartsAtUtc { get; set; }
    public DateTime EndsAtUtc { get; set; }
    public AppointmentStatus Status { get; set; } = AppointmentStatus.Requested;
    public string? Note { get; set; }
    public string? ResponseNote { get; set; }
    public DateTime? DecidedAtUtc { get; set; }
    public Guid? DecidedBy { get; set; }
    public string? ConfirmationJobId { get; set; }
    public string? ReminderJobId { get; set; }
    public DateTime? ReminderSentAtUtc { get; set; }
}

/// <summary>In-app notification (push/SMS delivery plugs in later).</summary>
public class AppNotification : TenantEntity
{
    public Guid UserId { get; set; }
    public string Type { get; set; } = "";
    public string Title { get; set; } = "";
    public string Body { get; set; } = "";
    public Guid? RelatedId { get; set; }
    public DateTime? ReadAtUtc { get; set; }
}

/// <summary>FCM push registration token for a user's device.</summary>
public class UserDeviceToken : TenantEntity
{
    public Guid UserId { get; set; }
    public string Token { get; set; } = "";
    /// <summary>android | ios | web</summary>
    public string Platform { get; set; } = "android";
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Audit & fallback log for every outbound SMS, Email, and Push delivery.</summary>
public class NotificationDeliveryLog : TenantEntity
{
    public Guid? NotificationId { get; set; }
    public Guid UserId { get; set; }
    /// <summary>Sms | Email | Push</summary>
    public string Channel { get; set; } = "";
    public string Provider { get; set; } = "";
    public string Recipient { get; set; } = "";
    /// <summary>Sent | Fallback | Failed | Skipped</summary>
    public string Status { get; set; } = "";
    public string? Error { get; set; }
    public string? PayloadJson { get; set; }
    public DateTime SentAtUtc { get; set; } = DateTime.UtcNow;
}
