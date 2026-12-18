using System.Collections.Concurrent;
using System.ComponentModel.DataAnnotations;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Modules.Academic;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Games;

public enum LiveArenaStatus { Lobby, Running, Finished }
public enum ArenaSourceType { Global, TenantSet, Mixed }

// ---------- Entities ----------
public class LiveArenaSession : TenantEntity
{
    public Guid ClassId { get; set; }
    public Guid HostTeacherId { get; set; }
    public string JoinPin { get; set; } = "";
    public string Title { get; set; } = "";
    public TargetLang Language { get; set; }
    public string Level { get; set; } = "A1";
    public int UnitNo { get; set; } = 1;
    public ArenaSourceType SourceType { get; set; } = ArenaSourceType.Mixed;
    public Guid? WordSetId { get; set; }
    public int QuestionCount { get; set; } = 10;
    public int SecondsPerQuestion { get; set; } = 15;
    public LiveArenaStatus Status { get; set; } = LiveArenaStatus.Lobby;
    public int CurrentQuestionIndex { get; set; } = -1;
    public DateTime? StartedAtUtc { get; set; }
    public DateTime? FinishedAtUtc { get; set; }
    public List<LiveArenaParticipant> Participants { get; set; } = [];
}

public class LiveArenaParticipant : TenantEntity
{
    public Guid SessionId { get; set; }
    public Guid StudentId { get; set; }
    public string DisplayName { get; set; } = "";
    public int TotalScore { get; set; }
    public int CorrectCount { get; set; }
    public int Streak { get; set; }
    public DateTime JoinedAtUtc { get; set; } = DateTime.UtcNow;
}

// ---------- DTOs ----------
public record CreateArenaSessionDto(
    [Required] Guid ClassId, [MaxLength(150)] string? Title, TargetLang Language,
    [Required, MaxLength(10)] string Level, [Range(1, 1000)] int UnitNo,
    [Range(3, 30)] int QuestionCount = 10, [Range(5, 60)] int SecondsPerQuestion = 15,
    ArenaSourceType SourceType = ArenaSourceType.Mixed, Guid? WordSetId = null);

public record ArenaParticipantDto(Guid StudentId, string DisplayName, int TotalScore, int CorrectCount, int Streak, int Rank);
public record ArenaSessionDto(
    Guid Id, Guid ClassId, string ClassName, string JoinPin, string Title, TargetLang Language, string Level, int UnitNo,
    int QuestionCount, int SecondsPerQuestion, LiveArenaStatus Status, int CurrentQuestionIndex, List<ArenaParticipantDto> Participants);

public record ArenaQuestionPayload(int Index, int Total, string Prompt, List<string> Options, bool IsRtl, string? GrammarTag, int Seconds, DateTime ServerTimeUtc);
public record ArenaAnswerAck(bool Accepted, bool IsCorrect, int Points, int TotalScore, int Streak);
public record ArenaQuestionEndedPayload(int Index, int CorrectIndex, int[] OptionCounts, List<ArenaParticipantDto> Leaderboard);
public record ArenaFinishedPayload(Guid SessionId, List<ArenaParticipantDto> Podium, List<ArenaParticipantDto> Leaderboard);
public record JoinArenaResult(Guid SessionId, string Title, string ClassName, TargetLang Language, LiveArenaStatus Status, int QuestionCount, int SecondsPerQuestion);

// ---------- In-memory live round state (singleton) ----------
public record ArenaQuestion(int Index, string Prompt, List<string> Options, int CorrectIndex, bool IsRtl, string? GrammarTag);

public class ActiveArenaState
{
    public Guid SessionId { get; init; }
    public Guid TenantId { get; init; }
    public Guid ClassId { get; init; }
    public Guid HostTeacherId { get; init; }
    public int SecondsPerQuestion { get; init; }
    public List<ArenaQuestion> Questions { get; init; } = [];
    public int CurrentIndex { get; set; } = -1;
    public DateTime QuestionStartedAtUtc { get; set; }
    public bool Revealed { get; set; }
    public ConcurrentDictionary<Guid, (int Selected, int Points, bool IsCorrect)> Answers { get; } = new();
    public ConcurrentDictionary<Guid, (string Name, int Score, int Correct, int Streak)> Scores { get; } = new();
}

public class LiveArenaStateStore
{
    public ConcurrentDictionary<Guid, ActiveArenaState> Sessions { get; } = new();
}

// ---------- Service ----------
public class LiveArenaService(AppDbContext db, ITenantContext tenant, ClassAccess access, LiveArenaStateStore store, StreakService streaks)
{
    public static string Group(Guid sessionId) => $"arena-{sessionId:N}";
    public static string HostGroup(Guid sessionId) => $"arena-host-{sessionId:N}";

    public async Task<ArenaSessionDto> CreateAsync(CreateArenaSessionDto dto)
    {
        var cls = await access.RequireManageAsync(dto.ClassId);
        var level = dto.Level.Trim().ToUpperInvariant();
        var allLangPool = await db.VocabularyItems
            .Where(v => v.Language == dto.Language && (v.ClassId == null || v.ClassId == dto.ClassId))
            .ToListAsync();

        List<VocabularyItem> sourcePool;
        if (dto.SourceType == ArenaSourceType.Global)
            sourcePool = allLangPool.Where(v => v.TenantId == null && v.Level == level).ToList();
        else if (dto.SourceType == ArenaSourceType.TenantSet)
        {
            if (dto.WordSetId is { } wsid)
                sourcePool = allLangPool.Where(v => v.TenantId != null && v.WordSetId == wsid).ToList();
            else
                sourcePool = allLangPool.Where(v => v.TenantId != null && v.Level == level).ToList();
        }
        else
        {
            sourcePool = dto.WordSetId is { } wsid
                ? allLangPool.Where(v => (v.TenantId == null && v.Level == level) || v.WordSetId == wsid).ToList()
                : allLangPool.Where(v => v.Level == level).ToList();
        }

        var unitItems = dto.SourceType == ArenaSourceType.TenantSet && dto.WordSetId is not null
            ? sourcePool.OrderBy(_ => Random.Shared.Next()).ToList()
            : sourcePool.Where(v => v.UnitNo == dto.UnitNo).OrderBy(_ => Random.Shared.Next()).ToList();
        if (unitItems.Count == 0) unitItems = sourcePool.OrderBy(_ => Random.Shared.Next()).ToList();
        if (unitItems.Count < 2 || allLangPool.Count < 2)
            throw AppException.BadRequest("Canlı yarışma için seçilen kaynakta en az 2 kelime olmalıdır.");

        var pool = allLangPool;
        var picked = unitItems.Take(dto.QuestionCount).ToList();
        var questions = new List<ArenaQuestion>();
        for (var i = 0; i < picked.Count; i++)
        {
            var v = picked[i];
            var distractors = pool.Where(p => p.Id != v.Id && p.MeaningTr != v.MeaningTr)
                .Select(p => p.MeaningTr).Distinct().OrderBy(_ => Random.Shared.Next()).Take(3).ToList();
            var opts = distractors.Append(v.MeaningTr).OrderBy(_ => Random.Shared.Next()).ToList();
            questions.Add(new(i, v.Word, opts, opts.IndexOf(v.MeaningTr), v.IsRtl, v.GrammarTag));
        }

        string pin;
        do { pin = Random.Shared.Next(100000, 999999).ToString(); }
        while (await db.LiveArenaSessions.IgnoreQueryFilters().AnyAsync(s => s.JoinPin == pin && s.Status != LiveArenaStatus.Finished));

        var session = new LiveArenaSession
        {
            ClassId = cls.Id, HostTeacherId = tenant.RequireUserId(), JoinPin = pin,
            Title = string.IsNullOrWhiteSpace(dto.Title) ? $"{cls.Name} Canlı Yarışma" : dto.Title.Trim(),
            Language = dto.Language, Level = level, UnitNo = dto.UnitNo,
            SourceType = dto.SourceType, WordSetId = dto.WordSetId,
            QuestionCount = questions.Count, SecondsPerQuestion = dto.SecondsPerQuestion, Status = LiveArenaStatus.Lobby
        };
        db.LiveArenaSessions.Add(session);
        await db.SaveChangesAsync();

        store.Sessions[session.Id] = new ActiveArenaState
        {
            SessionId = session.Id, TenantId = session.TenantId, ClassId = cls.Id,
            HostTeacherId = session.HostTeacherId, SecondsPerQuestion = dto.SecondsPerQuestion, Questions = questions
        };

        return ToDto(session, cls.Name, []);
    }

    public async Task<ArenaSessionDto> GetAsync(Guid id)
    {
        var s = await db.LiveArenaSessions.Include(x => x.Participants).FirstOrDefaultAsync(x => x.Id == id)
            ?? throw AppException.NotFound("Yarışma oturumu");
        await access.RequireManageAsync(s.ClassId);
        var clsName = await db.Classes.Where(c => c.Id == s.ClassId).Select(c => c.Name).FirstAsync();
        return ToDto(s, clsName, RankFromDb(s.Participants));
    }

    public async Task<(JoinArenaResult Result, List<ArenaParticipantDto> Lobby)> JoinByPinAsync(string pin)
    {
        var clean = pin.Trim();
        var s = await db.LiveArenaSessions.Include(x => x.Participants)
            .FirstOrDefaultAsync(x => x.JoinPin == clean && x.Status == LiveArenaStatus.Lobby)
            ?? throw AppException.NotFound("Aktif lobi bulunamadı (PIN geçersiz veya yarışma başlamış)");

        var me = tenant.RequireUserId();
        await access.RequireStudentInClassAsync(s.ClassId, me);
        var name = await db.Users.Where(u => u.Id == me).Select(u => u.FullName).FirstAsync();

        if (s.Participants.All(p => p.StudentId != me))
        {
            var p = new LiveArenaParticipant { SessionId = s.Id, StudentId = me, DisplayName = name };
            db.LiveArenaParticipants.Add(p);
            s.Participants.Add(p);
            await db.SaveChangesAsync();
        }
        if (store.Sessions.TryGetValue(s.Id, out var st))
            st.Scores.TryAdd(me, (name, 0, 0, 0));

        var clsName = await db.Classes.Where(c => c.Id == s.ClassId).Select(c => c.Name).FirstAsync();
        return (new(s.Id, s.Title, clsName, s.Language, s.Status, s.QuestionCount, s.SecondsPerQuestion), RankFromDb(s.Participants));
    }

    public async Task<ActiveArenaState> RequireHostStateAsync(Guid sessionId)
    {
        if (!store.Sessions.TryGetValue(sessionId, out var st))
            throw AppException.Conflict("Yarışma bellek oturumu bulunamadı (sunucu yeniden başlamış olabilir).");
        if (st.TenantId != tenant.TenantId || (!tenant.IsInRole(Roles.Director) && st.HostTeacherId != tenant.UserId))
            throw AppException.Forbidden();
        await Task.CompletedTask;
        return st;
    }

    public async Task<ArenaQuestionPayload?> AdvanceQuestionAsync(Guid sessionId, bool isStart)
    {
        var st = await RequireHostStateAsync(sessionId);
        var next = st.CurrentIndex + 1;
        if (next >= st.Questions.Count) return null;

        st.CurrentIndex = next;
        st.Revealed = false;
        st.Answers.Clear();
        st.QuestionStartedAtUtc = Utc.Now;

        var s = await db.LiveArenaSessions.FirstAsync(x => x.Id == sessionId);
        if (isStart) { s.Status = LiveArenaStatus.Running; s.StartedAtUtc = st.QuestionStartedAtUtc; }
        s.CurrentQuestionIndex = next;
        await db.SaveChangesAsync();

        var q = st.Questions[next];
        return new(q.Index, st.Questions.Count, q.Prompt, q.Options, q.IsRtl, q.GrammarTag, st.SecondsPerQuestion, st.QuestionStartedAtUtc);
    }

    public (ArenaAnswerAck Ack, int AnsweredCount, int TotalPlayers) SubmitAnswer(Guid sessionId, int questionIndex, int selectedIndex)
    {
        if (!store.Sessions.TryGetValue(sessionId, out var st) || st.TenantId != tenant.TenantId)
            throw AppException.NotFound("Yarışma");
        if (st.CurrentIndex != questionIndex || st.Revealed)
            return (new(false, false, 0, 0, 0), st.Answers.Count, st.Scores.Count);

        var me = tenant.RequireUserId();
        if (!st.Scores.TryGetValue(me, out var cur))
            throw AppException.Forbidden("Bu yarışmaya katılmadınız.");
        if (st.Answers.ContainsKey(me))
            return (new(false, false, 0, cur.Score, cur.Streak), st.Answers.Count, st.Scores.Count);

        var elapsedMs = (Utc.Now - st.QuestionStartedAtUtc).TotalMilliseconds;
        var limitMs = (st.SecondsPerQuestion + 1) * 1000.0;
        if (elapsedMs > limitMs)
            return (new(false, false, 0, cur.Score, cur.Streak), st.Answers.Count, st.Scores.Count);

        var q = st.Questions[questionIndex];
        var ok = selectedIndex == q.CorrectIndex;
        var points = 0;
        if (ok)
        {
            var ratio = Math.Clamp(1.0 - elapsedMs / (st.SecondsPerQuestion * 1000.0), 0, 1);
            points = 500 + (int)Math.Round(500.0 * ratio);
        }

        if (!st.Answers.TryAdd(me, (selectedIndex, points, ok)))
            return (new(false, false, 0, cur.Score, cur.Streak), st.Answers.Count, st.Scores.Count);

        var nextScore = cur.Score + points;
        var nextCorrect = cur.Correct + (ok ? 1 : 0);
        var nextStreak = ok ? cur.Streak + 1 : 0;
        st.Scores[me] = (cur.Name, nextScore, nextCorrect, nextStreak);

        return (new(true, ok, points, nextScore, nextStreak), st.Answers.Count, st.Scores.Count);
    }

    public async Task<ArenaQuestionEndedPayload> RevealAnswerAsync(Guid sessionId)
    {
        var st = await RequireHostStateAsync(sessionId);
        st.Revealed = true;
        var q = st.Questions[Math.Max(0, st.CurrentIndex)];
        var counts = new int[q.Options.Count];
        foreach (var ans in st.Answers.Values)
            if (ans.Selected >= 0 && ans.Selected < counts.Length) counts[ans.Selected]++;
        return new(q.Index, q.CorrectIndex, counts, RankFromMemory(st));
    }

    public async Task<ArenaFinishedPayload> FinishAsync(Guid sessionId)
    {
        var s = await db.LiveArenaSessions.Include(x => x.Participants).FirstOrDefaultAsync(x => x.Id == sessionId)
            ?? throw AppException.NotFound("Yarışma");
        await access.RequireManageAsync(s.ClassId);

        var now = Utc.Now;
        s.Status = LiveArenaStatus.Finished;
        s.FinishedAtUtc = now;

        if (store.Sessions.TryRemove(sessionId, out var st))
        {
            foreach (var p in s.Participants)
            {
                if (st.Scores.TryGetValue(p.StudentId, out var sc))
                {
                    p.TotalScore = sc.Score;
                    p.CorrectCount = sc.Correct;
                    p.Streak = sc.Streak;
                }
                // Feed earned XP into the weekly class leaderboard (via GameSession).
                var xp = Math.Max(10, p.TotalScore / 20);
                db.GameSessions.Add(new GameSession
                {
                    StudentId = p.StudentId, ClassId = s.ClassId, Mode = GameMode.MatchBlitz,
                    Language = s.Language, Level = s.Level, UnitNo = s.UnitNo,
                    StartedAtUtc = s.StartedAtUtc ?? now, CompletedAtUtc = now,
                    ItemCount = s.QuestionCount, CorrectCount = p.CorrectCount,
                    SuccessPercent = s.QuestionCount == 0 ? 0 : Math.Round(p.CorrectCount * 100m / s.QuestionCount, 1),
                    Score = p.TotalScore, Xp = xp
                });
            }
        }
        await db.SaveChangesAsync();

        foreach (var p in s.Participants)
            await streaks.RecordActivityAsync(p.StudentId);

        var board = RankFromDb(s.Participants);
        return new(s.Id, board.Take(3).ToList(), board);
    }

    public static List<ArenaParticipantDto> RankFromMemory(ActiveArenaState st) =>
        Rank(st.Scores.Select(kv => (kv.Key, kv.Value.Name, kv.Value.Score, kv.Value.Correct, kv.Value.Streak)));

    public static List<ArenaParticipantDto> RankFromDb(IEnumerable<LiveArenaParticipant> list) =>
        Rank(list.Select(p => (p.StudentId, p.DisplayName, p.TotalScore, p.CorrectCount, p.Streak)));

    private static List<ArenaParticipantDto> Rank(IEnumerable<(Guid Id, string Name, int Score, int Correct, int Streak)> src)
    {
        var ordered = src.OrderByDescending(x => x.Score).ThenByDescending(x => x.Correct).ThenBy(x => x.Name).ToList();
        var res = new List<ArenaParticipantDto>();
        var rank = 0; var prev = -1;
        for (var i = 0; i < ordered.Count; i++)
        {
            if (ordered[i].Score != prev) { rank = i + 1; prev = ordered[i].Score; }
            res.Add(new(ordered[i].Id, ordered[i].Name, ordered[i].Score, ordered[i].Correct, ordered[i].Streak, rank));
        }
        return res;
    }

    private static ArenaSessionDto ToDto(LiveArenaSession s, string clsName, List<ArenaParticipantDto> participants) =>
        new(s.Id, s.ClassId, clsName, s.JoinPin, s.Title, s.Language, s.Level, s.UnitNo, s.QuestionCount, s.SecondsPerQuestion, s.Status, s.CurrentQuestionIndex, participants);
}

// ---------- Controller ----------
[ApiController, Authorize, Route("api/v1/live-arena")]
public class LiveArenaController(LiveArenaService svc) : ControllerBase
{
    [HttpPost("sessions"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> Create(CreateArenaSessionDto dto) => Ok(await svc.CreateAsync(dto));

    [HttpGet("sessions/{id:guid}"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> Get(Guid id) => Ok(await svc.GetAsync(id));
}
