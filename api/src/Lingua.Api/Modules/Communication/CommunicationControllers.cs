using Lingua.Api.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Lingua.Api.Modules.Communication;

[ApiController, Authorize, Route("api/v1/chat")]
public class ChatController(ChatService chat) : ControllerBase
{
    /// <summary>Director: all class chats of the tenant. Teacher/Student/Parent: only their own classes.</summary>
    [HttpGet("rooms")] public async Task<IActionResult> Rooms() => Ok(await chat.ListRoomsAsync());

    [HttpGet("classes/{classId:guid}/messages")]
    public async Task<IActionResult> Messages(Guid classId, [FromQuery] DateTime? before, [FromQuery] int limit = 50)
        => Ok(await chat.GetMessagesAsync(classId, before?.ToUniversalTime(), limit));

    [HttpPost("classes/{classId:guid}/messages")]
    public async Task<IActionResult> Send(Guid classId, SendMessageDto dto) => Ok(await chat.SendAsync(classId, dto.Body));

    [HttpPut("classes/{classId:guid}/settings"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> Settings(Guid classId, UpdateChatSettingsDto dto) => Ok(await chat.UpdateSettingsAsync(classId, dto));

    [HttpDelete("messages/{messageId:guid}"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> Delete(Guid messageId) { await chat.DeleteMessageAsync(messageId); return NoContent(); }
}

[ApiController, Authorize, Route("api/v1/appointments")]
public class AppointmentsController(AppointmentService svc) : ControllerBase
{
    private const string Staff = $"{Roles.Director},{Roles.Teacher}";

    // Teacher / Director: availability
    [HttpPost("availability"), Authorize(Roles = Staff)]
    public async Task<IActionResult> CreateAvailability(CreateAvailabilityDto dto) => Ok(new { created = await svc.CreateAvailabilityAsync(dto) });

    [HttpGet("availability/mine"), Authorize(Roles = Staff)]
    public async Task<IActionResult> MySlots([FromQuery] DateTime? from, [FromQuery] DateTime? to)
        => Ok(await svc.ListMySlotsAsync(from?.ToUniversalTime(), to?.ToUniversalTime()));

    [HttpDelete("availability/{slotId:guid}"), Authorize(Roles = Staff)]
    public async Task<IActionResult> DeleteSlot(Guid slotId) { await svc.DeleteSlotAsync(slotId); return NoContent(); }

    // Parent: discover and request
    [HttpGet("owners"), Authorize(Roles = Roles.Parent)]
    public async Task<IActionResult> Owners() => Ok(await svc.ListOwnersForParentAsync());

    [HttpGet("owners/{ownerId:guid}/availability"), Authorize(Roles = Roles.Parent)]
    public async Task<IActionResult> FreeSlots(Guid ownerId, [FromQuery] DateTime? from, [FromQuery] DateTime? to)
        => Ok(await svc.ListFreeSlotsAsync(ownerId, from?.ToUniversalTime(), to?.ToUniversalTime()));

    [HttpPost, Authorize(Roles = Roles.Parent)]
    public async Task<IActionResult> RequestAppointment(CreateAppointmentDto dto) => Ok(await svc.RequestAsync(dto));

    [HttpGet, Authorize(Roles = $"{Staff},{Roles.Parent}")]
    public async Task<IActionResult> List([FromQuery] AppointmentStatus? status) => Ok(await svc.ListAsync(status));

    // Teacher / Director: decisions
    [HttpPost("{id:guid}/approve"), Authorize(Roles = Staff)]
    public async Task<IActionResult> Approve(Guid id) => Ok(await svc.ApproveAsync(id));

    [HttpPost("{id:guid}/reject"), Authorize(Roles = Staff)]
    public async Task<IActionResult> Reject(Guid id, DecisionDto dto) => Ok(await svc.RejectAsync(id, dto));

    [HttpPost("{id:guid}/cancel"), Authorize(Roles = $"{Staff},{Roles.Parent}")]
    public async Task<IActionResult> Cancel(Guid id) => Ok(await svc.CancelAsync(id));
}

[ApiController, Authorize, Route("api/v1/notifications")]
public class NotificationsController(AppointmentService svc) : ControllerBase
{
    [HttpGet("mine")] public async Task<IActionResult> Mine() => Ok(await svc.MyNotificationsAsync());
    [HttpPost("{id:guid}/read")] public async Task<IActionResult> Read(Guid id) { await svc.MarkReadAsync(id); return NoContent(); }
    [HttpPost("device-token")] public async Task<IActionResult> RegisterToken(DeviceTokenDto dto) { await svc.UpsertDeviceTokenAsync(dto); return NoContent(); }
    [HttpDelete("device-token")] public async Task<IActionResult> RemoveToken([FromQuery] string token) { await svc.RemoveDeviceTokenAsync(token); return NoContent(); }
}
