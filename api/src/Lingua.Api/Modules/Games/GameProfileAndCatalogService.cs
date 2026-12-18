using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Modules.Academic;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Games;

public class GameProfileAndCatalogService(AppDbContext db, ITenantContext tenant)
{
    private static readonly Dictionary<string, int> CefrOrder = new(StringComparer.OrdinalIgnoreCase)
    {
        ["A1"] = 1, ["A2"] = 2, ["B1"] = 3, ["B2"] = 4, ["C1"] = 5, ["C2"] = 6
    };

    private static int LevelRank(string level) => CefrOrder.TryGetValue(level.Trim(), out var r) ? r : 99;

    /// <summary>Returns levels and unit numbers that actually contain vocabulary (global + tenant) for the given language.</summary>
    public async Task<CatalogFiltersDto> GetCatalogFiltersAsync(TargetLang languageCode)
    {
        var me = tenant.UserId;
        TargetLang? defaultLang = null;
        string? defaultLevel = null;
        List<Guid> myClassIds = [];

        if (me is { } uid && tenant.IsInRole(Roles.Student))
        {
            myClassIds = await db.ClassStudents.Where(cs => cs.StudentId == uid).Select(cs => cs.ClassId).ToListAsync();
            if (myClassIds.Count > 0)
            {
                var first = await (from c in db.Classes
                                   where myClassIds.Contains(c.Id)
                                   join l in db.Languages on c.LanguageId equals l.Id
                                   join lv in db.Levels on c.LevelId equals lv.Id into lvg
                                   from lv in lvg.DefaultIfEmpty()
                                   orderby c.Name
                                   select new { l.Code, LevelCode = lv != null ? (string.IsNullOrEmpty(lv.Code) ? lv.Name : lv.Code) : null })
                    .FirstOrDefaultAsync();
                if (first is not null)
                {
                    defaultLang = first.Code;
                    defaultLevel = first.LevelCode;
                }
            }
        }

        var rows = await db.VocabularyItems
            .Where(v => v.Language == languageCode && (v.ClassId == null || (myClassIds.Count > 0 && myClassIds.Contains(v.ClassId.Value))))
            .Select(v => new { v.Level, v.UnitNo })
            .ToListAsync();

        var levels = rows
            .GroupBy(r => r.Level.Trim().ToUpperInvariant())
            .OrderBy(g => LevelRank(g.Key)).ThenBy(g => g.Key)
            .Select(g => new CatalogLevelDto(
                g.Key,
                g.Count(),
                g.GroupBy(x => x.UnitNo)
                    .OrderBy(u => u.Key)
                    .Select(u => new CatalogUnitDto(u.Key, u.Count()))
                    .ToList()))
            .ToList();

        return new(languageCode, defaultLang, defaultLevel, levels);
    }

    public async Task<StudentLanguageProfileDto> GetMyProfileAsync(TargetLang languageCode)
    {
        var me = tenant.RequireUserId();
        var p = await db.StudentLanguageProfiles.FirstOrDefaultAsync(x => x.StudentId == me && x.LanguageCode == languageCode);
        return p is null
            ? new(languageCode, "A1", GameDifficulty.Normal, null)
            : new(p.LanguageCode, p.CurrentLevel, p.PreferredDifficulty, p.PlacementCompletedAtUtc);
    }

    public async Task<List<StudentLanguageProfileDto>> ListMyProfilesAsync()
    {
        var me = tenant.RequireUserId();
        var list = await db.StudentLanguageProfiles.Where(x => x.StudentId == me).ToListAsync();
        return list.Select(p => new StudentLanguageProfileDto(p.LanguageCode, p.CurrentLevel, p.PreferredDifficulty, p.PlacementCompletedAtUtc)).ToList();
    }

    public async Task<StudentLanguageProfileDto> UpsertMyProfileAsync(UpdateStudentProfileDto dto)
    {
        var me = tenant.RequireUserId();
        var level = dto.CurrentLevel.Trim().ToUpperInvariant();
        var p = await db.StudentLanguageProfiles.FirstOrDefaultAsync(x => x.StudentId == me && x.LanguageCode == dto.LanguageCode);
        if (p is null)
        {
            p = new StudentLanguageProfile
            {
                StudentId = me, LanguageCode = dto.LanguageCode, CurrentLevel = level,
                PreferredDifficulty = dto.PreferredDifficulty, UpdatedAtUtc = Utc.Now
            };
            db.StudentLanguageProfiles.Add(p);
        }
        else
        {
            p.CurrentLevel = level;
            p.PreferredDifficulty = dto.PreferredDifficulty;
            p.UpdatedAtUtc = Utc.Now;
        }
        await db.SaveChangesAsync();
        return new(p.LanguageCode, p.CurrentLevel, p.PreferredDifficulty, p.PlacementCompletedAtUtc);
    }

    /// <summary>10-question quick adaptive-ordered placement mini-game (A1 -> C1).</summary>
    public async Task<PlacementMiniStartResponse> StartPlacementAsync(TargetLang languageCode)
    {
        var pool = await db.VocabularyItems.Where(v => v.Language == languageCode && v.ClassId == null).ToListAsync();
        if (pool.Count < 4) throw AppException.BadRequest("Seviye belirleme testi için bu dilde en az 4 kelime olmalıdır.");

        // Order easiest -> hardest while sampling up to 10 items spread across available levels.
        var byLevel = pool.GroupBy(v => LevelRank(v.Level)).OrderBy(g => g.Key).ToList();
        var picked = new List<VocabularyItem>();
        var queues = byLevel.Select(g => new Queue<VocabularyItem>(g.OrderBy(_ => Random.Shared.Next()))).ToList();
        while (picked.Count < 10 && queues.Any(q => q.Count > 0))
        {
            foreach (var q in queues)
            {
                if (q.Count > 0 && picked.Count < 10) picked.Add(q.Dequeue());
            }
        }
        picked = picked.OrderBy(v => LevelRank(v.Level)).ToList();

        var questions = new List<PlacementMiniQuestionDto>();
        for (var i = 0; i < picked.Count; i++)
        {
            var v = picked[i];
            var distractors = pool.Where(p => p.Id != v.Id && p.MeaningTr != v.MeaningTr)
                .Select(p => p.MeaningTr).Distinct().OrderBy(_ => Random.Shared.Next()).Take(3).ToList();
            var opts = distractors.Append(v.MeaningTr).OrderBy(_ => Random.Shared.Next()).ToList();
            questions.Add(new(i + 1, v.Id, v.Level, v.Word, v.IsRtl, v.GrammarTag, opts));
        }
        return new(languageCode, questions);
    }

    public async Task<PlacementMiniResultDto> SubmitPlacementAsync(SubmitPlacementMiniDto dto)
    {
        var me = tenant.RequireUserId();
        var given = dto.Answers.GroupBy(a => a.ItemId).ToDictionary(g => g.Key, g => g.Last().SelectedMeaning.Trim());
        var ids = given.Keys.ToList();
        var items = ids.Count == 0
            ? new Dictionary<Guid, VocabularyItem>()
            : await db.VocabularyItems.Where(v => ids.Contains(v.Id)).ToDictionaryAsync(v => v.Id);

        var correct = 0;
        var total = 0;
        foreach (var (id, ans) in given)
        {
            if (!items.TryGetValue(id, out var v)) continue;
            total++;
            if (string.Equals(v.MeaningTr.Trim(), ans, StringComparison.OrdinalIgnoreCase)) correct++;
        }
        var pct = total == 0 ? 0m : Math.Round(correct * 100m / total, 1);
        var assigned = pct <= 25 ? "A1" : pct <= 45 ? "A2" : pct <= 65 ? "B1" : pct <= 82 ? "B2" : "C1";

        var now = Utc.Now;
        var p = await db.StudentLanguageProfiles.FirstOrDefaultAsync(x => x.StudentId == me && x.LanguageCode == dto.LanguageCode);
        if (p is null)
        {
            p = new StudentLanguageProfile
            {
                StudentId = me, LanguageCode = dto.LanguageCode, CurrentLevel = assigned,
                PreferredDifficulty = GameDifficulty.Normal, PlacementCompletedAtUtc = now, UpdatedAtUtc = now
            };
            db.StudentLanguageProfiles.Add(p);
        }
        else
        {
            p.CurrentLevel = assigned;
            p.PlacementCompletedAtUtc = now;
            p.UpdatedAtUtc = now;
        }
        await db.SaveChangesAsync();

        var profileDto = new StudentLanguageProfileDto(p.LanguageCode, p.CurrentLevel, p.PreferredDifficulty, p.PlacementCompletedAtUtc);
        return new(dto.LanguageCode, correct, total, pct, assigned, profileDto);
    }

    /// <summary>60% weak/SRS due words + 40% new/other words at the student's current level.</summary>
    public async Task<List<VocabularyDto>> GetPersonalizedDeckAsync(TargetLang languageCode, int count)
    {
        count = Math.Clamp(count, 4, 40);
        var me = tenant.RequireUserId();
        var profile = await GetMyProfileAsync(languageCode);
        var level = profile.CurrentLevel.Trim().ToUpperInvariant();

        var myClassIds = await db.ClassStudents.Where(cs => cs.StudentId == me).Select(cs => cs.ClassId).ToListAsync();
        var allLang = await db.VocabularyItems
            .Where(v => v.Language == languageCode && (v.ClassId == null || (myClassIds.Count > 0 && myClassIds.Contains(v.ClassId.Value))))
            .ToListAsync();
        if (allLang.Count == 0) return [];

        var allIds = allLang.Select(v => v.Id).ToList();
        var states = await db.SrsStates
            .Where(s => s.StudentId == me && allIds.Contains(s.VocabularyItemId))
            .ToDictionaryAsync(s => s.VocabularyItemId);

        var now = Utc.Now;
        var levelPool = allLang.Where(v => v.Level.Equals(level, StringComparison.OrdinalIgnoreCase)).ToList();
        if (levelPool.Count == 0) levelPool = allLang;

        var weakTarget = (int)Math.Round(count * 0.6);
        var weak = allLang
            .Where(v => states.TryGetValue(v.Id, out var st) && (st.LapseCount > 0 || st.DueAtUtc <= now || st.EaseFactor < 2.3))
            .OrderBy(v => states[v.Id].DueAtUtc)
            .ThenByDescending(v => states[v.Id].LapseCount)
            .Take(weakTarget)
            .ToList();

        var pickedIds = weak.Select(v => v.Id).ToHashSet();
        var fresh = levelPool
            .Where(v => !pickedIds.Contains(v.Id) && !states.ContainsKey(v.Id))
            .OrderBy(_ => Random.Shared.Next())
            .Take(count - weak.Count)
            .ToList();
        foreach (var f in fresh) pickedIds.Add(f.Id);

        var deck = weak.Concat(fresh).ToList();
        if (deck.Count < count)
        {
            var rest = levelPool.Concat(allLang)
                .Where(v => !pickedIds.Contains(v.Id))
                .DistinctBy(v => v.Id)
                .OrderBy(_ => Random.Shared.Next())
                .Take(count - deck.Count);
            deck.AddRange(rest);
        }

        return deck.OrderBy(_ => Random.Shared.Next())
            .Select(x => new VocabularyDto(x.Id, x.TenantId, x.ClassId, x.WordSetId, x.Language, x.Level, x.UnitNo, x.Word,
                x.MeaningTr, x.ExampleSentence, x.GrammarTag, x.IsRtl, x.AudioUrl))
            .ToList();
    }
}
