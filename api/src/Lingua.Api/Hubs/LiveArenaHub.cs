using Lingua.Api.Common;
using Lingua.Api.Modules.Games;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace Lingua.Api.Hubs;

/// <summary>
/// Kahoot-style live class quiz. Connect to /hubs/live-arena?access_token=JWT.
/// Host calls: HostJoin, StartGame, RevealAnswer, NextQuestion, EndGame.
/// Student calls: JoinByPin, SubmitAnswer.
/// Server broadcasts: LobbyUpdated, GameStarted, QuestionStarted, AnswerCountUpdated (host), QuestionEnded, GameFinished.
/// </summary>
[Authorize]
public class LiveArenaHub(LiveArenaService arena, ITenantContextSetter tenantSetter) : Hub
{
    public Task HostJoin(Guid sessionId) => Run(async () =>
    {
        var st = await arena.RequireHostStateAsync(sessionId);
        await Groups.AddToGroupAsync(Context.ConnectionId, LiveArenaService.Group(sessionId));
        await Groups.AddToGroupAsync(Context.ConnectionId, LiveArenaService.HostGroup(sessionId));
        await Clients.Caller.SendAsync("LobbyUpdated", LiveArenaService.RankFromMemory(st));
    });

    public Task<JoinArenaResult> JoinByPin(string pin) => Run(async () =>
    {
        var (res, lobby) = await arena.JoinByPinAsync(pin);
        await Groups.AddToGroupAsync(Context.ConnectionId, LiveArenaService.Group(res.SessionId));
        await Clients.Group(LiveArenaService.Group(res.SessionId)).SendAsync("LobbyUpdated", lobby);
        return res;
    });

    public Task StartGame(Guid sessionId) => Run(async () =>
    {
        var q = await arena.AdvanceQuestionAsync(sessionId, isStart: true)
            ?? throw AppException.BadRequest("Soru bulunamadı.");
        await Clients.Group(LiveArenaService.Group(sessionId)).SendAsync("GameStarted", new { sessionId, total = q.Total });
        await Clients.Group(LiveArenaService.Group(sessionId)).SendAsync("QuestionStarted", q);
    });

    public Task<ArenaAnswerAck> SubmitAnswer(Guid sessionId, int questionIndex, int selectedIndex) => Run(async () =>
    {
        var (ack, answered, total) = arena.SubmitAnswer(sessionId, questionIndex, selectedIndex);
        if (ack.Accepted)
            await Clients.Group(LiveArenaService.HostGroup(sessionId)).SendAsync("AnswerCountUpdated", new { answered, total });
        return ack;
    });

    public Task RevealAnswer(Guid sessionId) => Run(async () =>
    {
        var payload = await arena.RevealAnswerAsync(sessionId);
        await Clients.Group(LiveArenaService.Group(sessionId)).SendAsync("QuestionEnded", payload);
    });

    public Task NextQuestion(Guid sessionId) => Run(async () =>
    {
        var q = await arena.AdvanceQuestionAsync(sessionId, isStart: false);
        if (q is not null)
        {
            await Clients.Group(LiveArenaService.Group(sessionId)).SendAsync("QuestionStarted", q);
            return;
        }
        var finished = await arena.FinishAsync(sessionId);
        await Clients.Group(LiveArenaService.Group(sessionId)).SendAsync("GameFinished", finished);
    });

    public Task EndGame(Guid sessionId) => Run(async () =>
    {
        var finished = await arena.FinishAsync(sessionId);
        await Clients.Group(LiveArenaService.Group(sessionId)).SendAsync("GameFinished", finished);
    });

    private async Task Run(Func<Task> action)
    {
        tenantSetter.Use(Context.User!);
        try { await action(); }
        catch (AppException ex) { throw new HubException(ex.Message); }
    }

    private async Task<T> Run<T>(Func<Task<T>> action)
    {
        tenantSetter.Use(Context.User!);
        try { return await action(); }
        catch (AppException ex) { throw new HubException(ex.Message); }
    }
}
