using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Modules.Academic;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Games;

public class GameAssignmentService(AppDbContext db, ITenantContext tenant, ClassAccess access)
{
    public async Task<GameAssignmentDto> CreateAsync(Guid classId, CreateGameAssignmentDto dto)
    {
        var cls = await access.RequireManageAsync(classId);
        var classLang = await db.Languages.Where(l => l.Id == cls.LanguageId).Select(l => (TargetLang?)l.Code).FirstOrDefaultAsync();
        if (classLang is not null && classLang != dto.Language) throw AppException.BadRequest("Görev dili sınıfın dili ile aynı olmalı.");

        var e = new ClassGameAssignment
        {
            ClassId = classId, Title = dto.Title, Language = dto.Language, Level = dto.Level.Trim().ToUpperInvariant(), UnitNo = dto.UnitNo,
            Modes = dto.Modes.Distinct().Select(m => m.ToString()).ToList(), MinSuccessPercent = dto.MinSuccessPercent,
            MinStars = dto.MinStars, TargetScore = dto.TargetScore, WordSetId = dto.WordSetId,
            DueAtUtc = Utc.From(dto.DueAt), CreatedBy = tenant.RequireUserId()
        };
        db.ClassGameAssignments.Add(e);
        await db.SaveChangesAsync();
        return ToDto(e, null);
    }

    public async Task<List<GameAssignmentDto>> ListAsync(Guid classId)
    {
        var me = tenant.RequireUserId();
        var isStudent = tenant.IsInRole(Roles.Student);
        if (isStudent) await access.RequireStudentInClassAsync(classId, me); else await access.RequireManageAsync(classId);

        var list = await db.ClassGameAssignments.Where(a => a.ClassId == classId).OrderByDescending(a => a.DueAtUtc).ToListAsync();
        if (!isStudent) return list.Select(a => ToDto(a, null)).ToList();

        var name = await db.Users.Where(u => u.Id == me).Select(u => u.FullName).FirstOrDefaultAsync() ?? "";
        var progress = await BuildProgressAsync(list, [(me, name)]);
        return list.Select(a => ToDto(a, progress[(a.Id, me)])).ToList();
    }

    /// <summary>Teacher: per student, per mode best result against the minimum success percentage.</summary>
    public async Task<AssignmentProgressDto> GetProgressAsync(Guid assignmentId)
    {
        var a = await db.ClassGameAssignments.FirstOrDefaultAsync(x => x.Id == assignmentId) ?? throw AppException.NotFound("Oyun görevi");
        await access.RequireManageAsync(a.ClassId);
        var students = (await (from cs in db.ClassStudents
                               where cs.ClassId == a.ClassId
                               join u in db.Users on cs.StudentId equals u.Id
                               orderby u.FullName
                               select new { u.Id, u.FullName }).ToListAsync()).Select(x => (x.Id, x.FullName)).ToList();
        var progress = await BuildProgressAsync([a], students);
        var rows = students.Select(s => progress[(a.Id, s.Id)]).ToList();
        return new(a.Id, rows.Count(r => r.Completed), rows.Count, rows);
    }

    private async Task<Dictionary<(Guid, Guid), StudentProgressDto>> BuildProgressAsync(
        List<ClassGameAssignment> assignments, List<(Guid Id, string Name)> students)
    {
        var aIds = assignments.Select(a => a.Id).ToList();
        var sIds = students.Select(s => s.Id).ToList();
        var sessions = await db.GameSessions
            .Where(s => s.AssignmentId != null && aIds.Contains(s.AssignmentId.Value) && sIds.Contains(s.StudentId) && s.CompletedAtUtc != null)
            .Select(s => new { AssignmentId = s.AssignmentId!.Value, s.StudentId, s.Mode, s.SuccessPercent, s.Score, s.Stars }).ToListAsync();

        var result = new Dictionary<(Guid, Guid), StudentProgressDto>();
        foreach (var a in assignments)
            foreach (var (id, name) in students)
            {
                var modes = a.Modes.Select(m =>
                {
                    var mode = Enum.Parse<GameMode>(m);
                    var mine = sessions.Where(x => x.AssignmentId == a.Id && x.StudentId == id && x.Mode == mode).ToList();
                    var best = mine.Count == 0 ? 0 : mine.Max(x => x.SuccessPercent);
                    var bestScore = mine.Count == 0 ? 0 : mine.Max(x => x.Score);
                    var bestStars = mine.Count == 0 ? 0 : mine.Max(x => x.Stars);
                    var ok = mine.Count > 0 && best >= a.MinSuccessPercent
                             && (a.MinStars is null || bestStars >= a.MinStars)
                             && (a.TargetScore is null || bestScore >= a.TargetScore);
                    return new ModeProgressDto(mode, best, ok, mine.Count, bestScore, bestStars);
                }).ToList();
                result[(a.Id, id)] = new(id, name, modes, modes.All(m => m.Passed));
            }
        return result;
    }

    private static GameAssignmentDto ToDto(ClassGameAssignment a, StudentProgressDto? mine) =>
        new(a.Id, a.ClassId, a.Title, a.Language, a.Level, a.UnitNo, a.Modes, a.MinSuccessPercent, a.DueAtUtc, mine, a.MinStars, a.TargetScore, a.WordSetId);
}

public class GameReportService(AppDbContext db, ITenantContext tenant, ClassAccess access)
{
    /// <summary>Teacher report: vocabulary the class gets wrong the most.</summary>
    public async Task<List<StrugglingWordDto>> StrugglingWordsAsync(Guid classId, int days, int top)
    {
        await access.RequireManageAsync(classId);
        var since = Utc.Now.AddDays(-Math.Clamp(days, 1, 365));
        var rows = await (from i in db.GameSessionItems
                          join s in db.GameSessions on i.SessionId equals s.Id
                          where s.ClassId == classId && s.CompletedAtUtc >= since && i.ItemKind == GameItemKind.Vocabulary && i.IsCorrect != null
                          select new { i.ItemId, s.StudentId, Ok = i.IsCorrect!.Value }).ToListAsync();

        var stats = rows.GroupBy(r => r.ItemId).Select(g => new
        {
            ItemId = g.Key, Attempts = g.Count(), Wrong = g.Count(x => !x.Ok),
            Students = g.Where(x => !x.Ok).Select(x => x.StudentId).Distinct().Count()
        }).Where(x => x.Wrong > 0).OrderByDescending(x => x.Wrong).ThenByDescending(x => (double)x.Wrong / x.Attempts)
          .Take(Math.Clamp(top, 1, 100)).ToList();

        var ids = stats.Select(x => x.ItemId).ToList();
        var words = await db.VocabularyItems.Where(v => ids.Contains(v.Id)).ToDictionaryAsync(v => v.Id);
        return stats.Where(x => words.ContainsKey(x.ItemId)).Select(x => new StrugglingWordDto(
            x.ItemId, words[x.ItemId].Word, words[x.ItemId].MeaningTr, x.Attempts, x.Wrong,
            Math.Round(x.Wrong * 100m / x.Attempts, 1), x.Students)).ToList();
    }

    /// <summary>Class-only leaderboard; the window is the UTC week (Mon 00:00 → next Mon), so it resets weekly.</summary>
    public async Task<LeaderboardDto> LeaderboardAsync(Guid classId, int weeksAgo)
    {
        var me = tenant.RequireUserId();
        if (tenant.IsInRole(Roles.Student)) await access.RequireStudentInClassAsync(classId, me);
        else await access.RequireManageAsync(classId);

        var today = Utc.Now.Date;
        var start = today.AddDays(-(((int)today.DayOfWeek + 6) % 7) - 7 * Math.Max(0, weeksAgo));
        var end = start.AddDays(7);

        var totals = await db.GameSessions
            .Where(s => s.ClassId == classId && s.CompletedAtUtc >= start && s.CompletedAtUtc < end)
            .GroupBy(s => s.StudentId)
            .Select(g => new { StudentId = g.Key, Xp = g.Sum(x => x.Xp), Sessions = g.Count() }).ToListAsync();
        var students = await (from cs in db.ClassStudents
                              where cs.ClassId == classId
                              join u in db.Users on cs.StudentId equals u.Id
                              select new { u.Id, u.FullName }).ToListAsync();

        var ordered = students.Select(s =>
            {
                var t = totals.FirstOrDefault(x => x.StudentId == s.Id);
                return (s.Id, s.FullName, Xp: t?.Xp ?? 0, Sessions: t?.Sessions ?? 0);
            })
            .OrderByDescending(x => x.Xp).ThenBy(x => x.FullName).ToList();

        var entries = new List<LeaderboardEntryDto>();
        var rank = 0; var prevXp = -1;
        for (var i = 0; i < ordered.Count; i++)
        {
            if (ordered[i].Xp != prevXp) { rank = i + 1; prevXp = ordered[i].Xp; }
            entries.Add(new(rank, ordered[i].Id, ordered[i].FullName, ordered[i].Xp, ordered[i].Sessions, ordered[i].Id == me));
        }
        return new(classId, start, end, entries);
    }
}
