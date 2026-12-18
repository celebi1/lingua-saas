using System.ComponentModel.DataAnnotations;

namespace Lingua.Api.Modules.Communication;

// ---------- Chat ----------
public record SendMessageDto([Required, MaxLength(2000)] string Body);
public record ChatMessageDto(Guid Id, Guid ClassId, Guid SenderId, string SenderName, string SenderRole, string Body, DateTime SentAtUtc, bool IsDeleted);

/// <summary>Quiet hours are UTC "HH:mm" strings (null = disabled).</summary>
public record UpdateChatSettingsDto(bool AnnouncementOnly, string? QuietHoursStart, string? QuietHoursEnd);
public record ChatSettingsDto(Guid ClassId, bool AnnouncementOnly, string? QuietHoursStart, string? QuietHoursEnd);
public record ChatRoomDto(Guid ClassId, string ClassName, ChatSettingsDto Settings, bool CanWriteNow,
    DateTime? LastMessageAtUtc, string? LastMessagePreview);

// ---------- Appointments ----------
/// <summary>Weekly window in the owner's local time (see UtcOffsetMinutes), Start/End as "HH:mm".</summary>
public record WeeklyWindowDto(DayOfWeek Day, [Required] string Start, [Required] string End);

/// <summary>Expands weekly windows into concrete UTC slots for the next N weeks.</summary>
public record CreateAvailabilityDto(
    DateOnly FromDate, [Range(1, 12)] int Weeks, [Range(10, 120)] int SlotMinutes,
    [Range(-720, 840)] int UtcOffsetMinutes, [Required, MinLength(1)] List<WeeklyWindowDto> Windows);

public record SlotDto(Guid Id, Guid OwnerId, DateTime StartsAtUtc, DateTime EndsAtUtc, int SlotMinutes, bool IsBooked);
public record AppointmentOwnerDto(Guid Id, string FullName, string Role, int AvailableSlotCount = 0);

public record CreateAppointmentDto([Required] Guid SlotId, [Required] Guid StudentId, [MaxLength(500)] string? Note);
public record DecisionDto([MaxLength(500)] string? Note);
public record AppointmentDto(Guid Id, Guid SlotId, Guid OwnerId, string OwnerName, Guid ParentId, string ParentName,
    Guid StudentId, string StudentName, DateTime StartsAtUtc, DateTime EndsAtUtc, AppointmentStatus Status, string? Note, string? ResponseNote);

public record NotificationDto(Guid Id, string Type, string Title, string Body, Guid? RelatedId, DateTime CreatedAtUtc, DateTime? ReadAtUtc);
public record DeviceTokenDto([Required, MaxLength(512)] string Token, [MaxLength(20)] string? Platform);
