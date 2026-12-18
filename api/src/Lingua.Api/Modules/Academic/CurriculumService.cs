using Hangfire;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Infrastructure.Tts;
using Lingua.Api.Modules.Games;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Academic;

public class CurriculumService(AppDbContext db, ITenantContext tenant, ClassAccess access, IBackgroundJobClient jobs, StreakService streaks)
{
    // ---------- Hierarchy: Language -> Level -> Unit -> LessonPage ----------
    public async Task<LanguageDto> CreateLanguageAsync(CreateLanguageDto dto)
    {
        if (await db.Languages.AnyAsync(l => l.Code == dto.Code)) throw AppException.Conflict("Bu dil zaten tanımlı.");
        var e = new Language { Code = dto.Code, Name = dto.Name };
        db.Languages.Add(e);
        await db.SaveChangesAsync();
        return new(e.Id, e.Code, e.Name);
    }

    public Task<List<LanguageDto>> ListLanguagesAsync()
        => db.Languages.OrderBy(l => l.Code).Select(l => new LanguageDto(l.Id, l.Code, l.Name)).ToListAsync();

    public async Task<LevelDto> CreateLevelAsync(Guid languageId, CreateLevelDto dto)
    {
        if (!await db.Languages.AnyAsync(l => l.Id == languageId)) throw AppException.NotFound("Dil");
        var e = new Level { LanguageId = languageId, Name = dto.Name, OrderNo = dto.OrderNo };
        db.Levels.Add(e);
        await db.SaveChangesAsync();
        return new(e.Id, e.LanguageId, e.Name, e.OrderNo);
    }

    public Task<List<LevelDto>> ListLevelsAsync(Guid languageId)
        => db.Levels.Where(l => l.LanguageId == languageId).OrderBy(l => l.OrderNo)
            .Select(l => new LevelDto(l.Id, l.LanguageId, l.Name, l.OrderNo)).ToListAsync();

    public async Task<UnitDto> CreateUnitAsync(Guid levelId, CreateUnitDto dto)
    {
        if (!await db.Levels.AnyAsync(l => l.Id == levelId)) throw AppException.NotFound("Seviye");
        var e = new Unit { LevelId = levelId, Title = dto.Title, OrderNo = dto.OrderNo };
        db.Units.Add(e);
        await db.SaveChangesAsync();
        return new(e.Id, e.LevelId, e.Title, e.OrderNo);
    }

    public Task<List<UnitDto>> ListUnitsAsync(Guid levelId)
        => db.Units.Where(u => u.LevelId == levelId).OrderBy(u => u.OrderNo)
            .Select(u => new UnitDto(u.Id, u.LevelId, u.Title, u.OrderNo)).ToListAsync();

    // ---------- Lesson pages ----------
    public async Task<LessonPageDto> CreatePageAsync(Guid unitId, LessonPageRequest dto)
    {
        if (!await db.Units.AnyAsync(u => u.Id == unitId)) throw AppException.NotFound("Ünite");
        if (await db.LessonPages.AnyAsync(p => p.UnitId == unitId && p.PageNo == dto.PageNo))
            throw AppException.Conflict("Bu sayfa numarası ünitede zaten var.");
        var e = new LessonPage { UnitId = unitId, CreatedBy = tenant.RequireUserId() };
        Apply(e, dto);
        db.LessonPages.Add(e);
        await db.SaveChangesAsync();
        if (string.IsNullOrWhiteSpace(e.AudioUrl))
        {
            var tid = tenant.RequireTenantId(); var id = e.Id;
            jobs.Enqueue<TtsGenerationJob>(j => j.GenerateForLessonPageAsync(tid, id, CancellationToken.None));
        }
        return ToDto(e, null);
    }

    public async Task<LessonPageDto> UpdatePageAsync(Guid pageId, LessonPageRequest dto)
    {
        var e = await db.LessonPages.FirstOrDefaultAsync(p => p.Id == pageId) ?? throw AppException.NotFound("Sayfa");
        if (e.PageNo != dto.PageNo && await db.LessonPages.AnyAsync(p => p.UnitId == e.UnitId && p.PageNo == dto.PageNo))
            throw AppException.Conflict("Bu sayfa numarası ünitede zaten var.");
        Apply(e, dto);
        await db.SaveChangesAsync();
        return ToDto(e, null);
    }

    public async Task<LessonPageDto> GetPageAsync(Guid pageId)
    {
        var e = await db.LessonPages.FirstOrDefaultAsync(p => p.Id == pageId) ?? throw AppException.NotFound("Sayfa");
        var done = await IsCompletedAsync([e.Id]);
        return ToDto(e, tenant.IsInRole(Roles.Student) ? done.Contains(e.Id) : null);
    }

    public async Task<List<LessonPageDto>> ListPagesAsync(Guid unitId, bool? preClassOnly)
    {
        var q = db.LessonPages.Where(p => p.UnitId == unitId);
        if (preClassOnly == true) q = q.Where(p => p.IsPreClassRequired);
        var pages = await q.OrderBy(p => p.PageNo).ToListAsync();
        var done = await IsCompletedAsync(pages.Select(p => p.Id).ToList());
        var isStudent = tenant.IsInRole(Roles.Student);
        return pages.Select(p => ToDto(p, isStudent ? done.Contains(p.Id) : null)).ToList();
    }

    /// <summary>Student marks a page as finished (idempotent).</summary>
    public async Task CompletePageAsync(Guid pageId)
    {
        var studentId = tenant.RequireUserId();
        if (!await db.LessonPages.AnyAsync(p => p.Id == pageId)) throw AppException.NotFound("Sayfa");
        if (await db.LessonPageProgresses.AnyAsync(x => x.LessonPageId == pageId && x.StudentId == studentId)) return;
        db.LessonPageProgresses.Add(new LessonPageProgress { LessonPageId = pageId, StudentId = studentId });
        await db.SaveChangesAsync();
        await streaks.RecordActivityAsync(studentId);
    }

    /// <summary>Teacher view: who in the class has completed the "study before class" pages.</summary>
    public async Task<ClassReadinessDto> GetReadinessAsync(Guid classId, Guid? unitId)
    {
        var cls = await access.RequireManageAsync(classId);

        var pages = db.LessonPages.Where(p => p.IsPreClassRequired);
        pages = unitId is not null
            ? pages.Where(p => p.UnitId == unitId)
            : cls.LevelId is not null
                ? pages.Where(p => p.Unit!.LevelId == cls.LevelId)
                : pages.Where(p => p.Unit!.Level!.LanguageId == cls.LanguageId);
        var pageIds = await pages.Select(p => p.Id).ToListAsync();

        var students = await (from cs in db.ClassStudents
                              where cs.ClassId == classId
                              join u in db.Users on cs.StudentId equals u.Id
                              orderby u.FullName
                              select new { u.Id, u.FullName }).ToListAsync();

        var progress = await db.LessonPageProgresses
            .Where(x => pageIds.Contains(x.LessonPageId))
            .Select(x => new { x.StudentId, x.LessonPageId }).ToListAsync();
        var byStudent = progress.GroupBy(x => x.StudentId).ToDictionary(g => g.Key, g => g.Select(x => x.LessonPageId).ToHashSet());

        var rows = students.Select(s =>
        {
            var done = byStudent.GetValueOrDefault(s.Id) ?? [];
            var missing = pageIds.Where(id => !done.Contains(id)).ToList();
            return new StudentReadinessDto(s.Id, s.FullName, pageIds.Count, pageIds.Count - missing.Count, missing.Count == 0, missing);
        }).ToList();

        return new(classId, unitId, pageIds.Count, rows.Count(r => r.IsReady), rows.Count, rows);
    }

    private async Task<HashSet<Guid>> IsCompletedAsync(List<Guid> pageIds)
    {
        if (!tenant.IsInRole(Roles.Student) || tenant.UserId is not { } me) return [];
        return (await db.LessonPageProgresses.Where(x => x.StudentId == me && pageIds.Contains(x.LessonPageId))
            .Select(x => x.LessonPageId).ToListAsync()).ToHashSet();
    }

    private static void Apply(LessonPage e, LessonPageRequest d)
    {
        e.PageNo = d.PageNo;
        e.Title = d.Title;
        e.ContentMarkdown = d.ContentMarkdown ?? "";
        e.ExampleSentences = d.ExampleSentences ?? [];
        e.AttachmentUrls = d.AttachmentUrls ?? [];
        e.AudioUrl = d.AudioUrl;
        e.IsPreClassRequired = d.IsPreClassRequired;
    }

    private static LessonPageDto ToDto(LessonPage p, bool? done) => new(
        p.Id, p.UnitId, p.PageNo, p.Title, p.ContentMarkdown, p.ExampleSentences, p.AttachmentUrls,
        p.AudioUrl, p.IsPreClassRequired, done);
}
