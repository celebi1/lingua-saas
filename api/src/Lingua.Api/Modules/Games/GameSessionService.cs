using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Modules.Academic;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Games;

public class GameSessionService(AppDbContext db, ITenantContext tenant, ClassAccess access, StreakService streaks)
{
    private const int XpPerCorrect = 10;
    private const int PerfectBonusXp = 10;

    public async Task<GameSessionDto> StartAsync(StartSessionDto dto)
    {
        var me = tenant.RequireUserId();
        var language = dto.Language; var level = dto.Level.Trim().ToUpperInvariant(); var unit = dto.UnitNo;
        var classId = dto.ClassId;

        if (dto.AssignmentId is { } aid)
        {
            var a = await db.ClassGameAssignments.FirstOrDefaultAsync(x => x.Id == aid) ?? throw AppException.NotFound("Oyun görevi");
            if (!a.Modes.Contains(dto.Mode.ToString())) throw AppException.BadRequest("Bu mod göreve dahil değil.");
            classId = a.ClassId; language = a.Language; level = a.Level; unit = a.UnitNo;
        }
        if (classId is { } c) await access.RequireStudentInClassAsync(c, me);

        var session = new GameSession
        {
            StudentId = me, ClassId = classId, AssignmentId = dto.AssignmentId, Mode = dto.Mode,
            Language = language, Level = level, UnitNo = unit
        };

        var questions = dto.Mode switch
        {
            GameMode.SentenceBuilder => await BuildGrammarAsync(session, GrammarKind.SentenceBuilder, dto.Count),
            GameMode.Cloze => await BuildGrammarAsync(session, GrammarKind.Cloze, dto.Count),
            _ => await BuildVocabularyAsync(session, dto.Count)
        };
        if (questions.Count == 0) throw AppException.NotFound("Bu seçim için oyun içeriği");

        session.ItemCount = questions.Count;
        db.GameSessions.Add(session);
        await db.SaveChangesAsync();
        return new(session.Id, session.Mode, language, level, unit, classId, dto.AssignmentId, questions);
    }

    public async Task<SessionResultDto> CompleteAsync(Guid sessionId, CompleteSessionDto dto)
    {
        var me = tenant.RequireUserId();
        var s = await db.GameSessions.Include(x => x.Items).FirstOrDefaultAsync(x => x.Id == sessionId && x.StudentId == me)
                ?? throw AppException.NotFound("Oyun oturumu");
        if (s.CompletedAtUtc is not null) throw AppException.Conflict("Bu oturum zaten tamamlandı.");

        var given = dto.Answers.GroupBy(a => a.ItemId).ToDictionary(g => g.Key, g => g.Last());
        if (given.Keys.Any(id => s.Items.All(i => i.ItemId != id))) throw AppException.BadRequest("Oturuma ait olmayan öğe cevabı var.");

        var vocabIds = s.Items.Where(i => i.ItemKind == GameItemKind.Vocabulary).Select(i => i.ItemId).ToList();
        var grammarIds = s.Items.Where(i => i.ItemKind == GameItemKind.Grammar).Select(i => i.ItemId).ToList();
        var vocab = await db.VocabularyItems.Where(v => vocabIds.Contains(v.Id)).ToDictionaryAsync(v => v.Id);
        var grammar = await db.GrammarItems.Where(g => grammarIds.Contains(g.Id)).ToDictionaryAsync(g => g.Id);

        var now = Utc.Now;
        var results = new List<ItemResultDto>();
        var states = await db.SrsStates.Where(x => x.StudentId == me && vocabIds.Contains(x.VocabularyItemId))
            .ToDictionaryAsync(x => x.VocabularyItemId);

        foreach (var item in s.Items.OrderBy(i => i.OrderNo))
        {
            given.TryGetValue(item.ItemId, out var a);
            item.Answer = a?.Answer; item.Rating = a?.Rating; item.TimeMs = a?.TimeMs;

            string correctAnswer; string? explanation = null; bool ok;
            if (item.ItemKind == GameItemKind.Vocabulary)
            {
                var v = vocab[item.ItemId];
                (ok, correctAnswer) = s.Mode switch
                {
                    GameMode.Flashcards => (a?.Rating is >= 3, v.MeaningTr),
                    GameMode.Listening => (Same(a?.Answer, v.Word), v.Word),
                    _ => (Same(a?.Answer, v.MeaningTr), v.MeaningTr)   // MatchBlitz
                };
                if (a is null) ok = false;

                // SRS: wrong → quality 1 (returns in minutes); right → rating, or 4 (5 if fast)
                var quality = s.Mode == GameMode.Flashcards ? a?.Rating ?? 0
                    : ok ? (a?.TimeMs is < 3000 ? 5 : 4) : 1;
                if (!states.TryGetValue(v.Id, out var st))
                {
                    st = new SrsState { StudentId = me, VocabularyItemId = v.Id };
                    db.SrsStates.Add(st);
                    states[v.Id] = st;
                }
                SrsScheduler.Apply(st, quality, now);
            }
            else
            {
                var g = grammar[item.ItemId];
                correctAnswer = g.Payload.CorrectAnswer;
                explanation = g.Payload.Explanation;
                ok = a?.Answer is not null && Normalize(a.Answer) == Normalize(g.Payload.CorrectAnswer);
            }

            item.IsCorrect = ok;
            results.Add(new(item.OrderNo, item.ItemId, ok, a?.Answer ?? (a?.Rating is { } r ? $"rating:{r}" : null), correctAnswer, explanation));
        }

        s.CorrectCount = results.Count(r => r.IsCorrect);
        s.SuccessPercent = s.ItemCount == 0 ? 0 : Math.Round(s.CorrectCount * 100m / s.ItemCount, 1);
        s.Score = s.CorrectCount * XpPerCorrect;
        s.Xp = s.Score + (s.CorrectCount == s.ItemCount ? PerfectBonusXp : 0);
        s.CompletedAtUtc = now;

        decimal? required = null;
        if (s.AssignmentId is { } aid)
        {
            required = await db.ClassGameAssignments.Where(x => x.Id == aid).Select(x => (decimal?)x.MinSuccessPercent).FirstOrDefaultAsync();
            s.Passed = required is not null && s.SuccessPercent >= required;
        }

        await db.SaveChangesAsync();
        await streaks.RecordActivityAsync(me);
        return new(s.Id, s.Mode, s.ItemCount, s.CorrectCount, s.SuccessPercent, s.Score, s.Xp, s.Passed, required, results);
    }

    // ---------------- question builders ----------------

    private async Task<List<GameQuestionDto>> BuildVocabularyAsync(GameSession s, int count)
    {
        var pool = await db.VocabularyItems
            .Where(v => v.Language == s.Language && v.Level == s.Level && (v.ClassId == null || v.ClassId == s.ClassId))
            .ToListAsync();
        var candidates = pool.Where(v => v.UnitNo == s.UnitNo).ToList();
        if (candidates.Count == 0) return [];

        var ids = candidates.Select(c => c.Id).ToList();
        var me = s.StudentId;
        var states = await db.SrsStates.Where(x => x.StudentId == me && ids.Contains(x.VocabularyItemId))
            .ToDictionaryAsync(x => x.VocabularyItemId);
        var now = Utc.Now;

        // SRS order: due cards first (wrongly-answered ones are due earliest), then new cards, then not-yet-due.
        var due = candidates.Where(c => states.TryGetValue(c.Id, out var st) && st.DueAtUtc <= now)
            .OrderBy(c => states[c.Id].DueAtUtc).ThenByDescending(c => states[c.Id].LapseCount);
        var fresh = candidates.Where(c => !states.ContainsKey(c.Id)).OrderBy(_ => Random.Shared.Next());
        var later = candidates.Where(c => states.TryGetValue(c.Id, out var st) && st.DueAtUtc > now)
            .OrderBy(c => states[c.Id].DueAtUtc);
        var picked = due.Concat(fresh).Concat(later).Take(count).ToList();
        if (s.Mode != GameMode.Flashcards) picked = picked.OrderBy(_ => Random.Shared.Next()).ToList();

        var result = new List<GameQuestionDto>();
        var order = 0;
        foreach (var v in picked)
        {
            order++;
            s.Items.Add(new GameSessionItem { OrderNo = order, ItemKind = GameItemKind.Vocabulary, ItemId = v.Id });
            var others = pool.Where(p => p.Id != v.Id).OrderBy(_ => Random.Shared.Next()).Take(3).ToList();

            result.Add(s.Mode switch
            {
                GameMode.Flashcards => new(order, v.Id, GameItemKind.Vocabulary, v.IsRtl, v.Word, v.MeaningTr, v.ExampleSentence, v.GrammarTag, v.AudioUrl, null, null, null, null, null),
                GameMode.Listening => new(order, v.Id, GameItemKind.Vocabulary, v.IsRtl, null, null, null, null, v.AudioUrl, v.Word, null, null,
                    Shuffle(others.Select(o => o.Word).Append(v.Word)), null),
                _ => new(order, v.Id, GameItemKind.Vocabulary, v.IsRtl, v.Word, null, null, v.GrammarTag, v.AudioUrl, null, null, null,
                    Shuffle(others.Select(o => o.MeaningTr).Append(v.MeaningTr).Distinct()), null)
            });
        }
        return result;
    }

    private async Task<List<GameQuestionDto>> BuildGrammarAsync(GameSession s, GrammarKind kind, int count)
    {
        var items = (await db.GrammarItems
            .Where(g => g.Language == s.Language && g.Level == s.Level && g.UnitNo == s.UnitNo && g.Kind == kind &&
                        (g.ClassId == null || g.ClassId == s.ClassId))
            .ToListAsync()).OrderBy(_ => Random.Shared.Next()).Take(count).ToList();

        var result = new List<GameQuestionDto>();
        var order = 0;
        foreach (var g in items)
        {
            order++;
            s.Items.Add(new GameSessionItem { OrderNo = order, ItemKind = GameItemKind.Grammar, ItemId = g.Id });
            var p = g.Payload;
            if (kind == GrammarKind.Cloze)
            {
                var shown = p.Tokens.Select((t, i) => i == p.BlankIndex ? "___" : t).ToList();
                result.Add(new(order, g.Id, GameItemKind.Grammar, g.IsRtl, null, null, null, null, null, null, shown, p.BlankIndex, Shuffle(p.Options), p.TranslationTr));
            }
            else
            {
                result.Add(new(order, g.Id, GameItemKind.Grammar, g.IsRtl, null, null, null, null, null, null,
                    Shuffle(p.Tokens.Concat(p.Options)), null, null, p.TranslationTr));
            }
        }
        return result;
    }

    private static List<string> Shuffle(IEnumerable<string> src) => src.OrderBy(_ => Random.Shared.Next()).ToList();
    private static bool Same(string? a, string? b) => a is not null && b is not null && string.Equals(a.Trim(), b.Trim(), StringComparison.OrdinalIgnoreCase);
    private static string Normalize(string s) => string.Join(' ', s.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
}
