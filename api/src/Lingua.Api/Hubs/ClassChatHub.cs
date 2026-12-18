using Lingua.Api.Common;
using Lingua.Api.Modules.Communication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace Lingua.Api.Hubs;

/// <summary>
/// Real-time class chat. Connect to /hubs/class-chat?access_token=JWT.
/// Client → server: JoinClass(classId), LeaveClass(classId), SendMessage(classId, body).
/// Server → client: ReceiveMessage, MessageDeleted, SettingsChanged.
/// All access / announcement-mode / quiet-hours rules live in ChatService and are enforced server-side.
/// </summary>
[Authorize]
public class ClassChatHub(ChatService chat, ITenantContextSetter tenantSetter) : Hub
{
    public Task JoinClass(Guid classId) => Run(async () =>
    {
        await chat.RequireReadAsync(classId);
        await Groups.AddToGroupAsync(Context.ConnectionId, ChatService.Group(classId));
    });

    public Task LeaveClass(Guid classId) => Groups.RemoveFromGroupAsync(Context.ConnectionId, ChatService.Group(classId));

    public Task SendMessage(Guid classId, string body) => Run(() => chat.SendAsync(classId, body));

    // Hub calls don't always carry an HttpContext, so the identity comes from the authenticated connection.
    private async Task Run(Func<Task> action)
    {
        tenantSetter.Use(Context.User!);
        try { await action(); }
        catch (AppException ex) { throw new HubException(ex.Message); }
    }
}
