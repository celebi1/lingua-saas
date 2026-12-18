using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Modules.Games;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Academic;

public class HomeworkService(AppDbContext db, ITenantContext tenant, ClassAccess access, StreakService streaks)
{
    public async Task<HomeworkDto> CreateAsync(Guid classId, CreateHomeworkDto dto)
    {
        await access.RequireManageAsync(classId);
        var due = Utc.From(dto.DueAt);
        if (dto.UnitId is { } u && !await db.Units.AnyAsync(x => x.Id == u)) throw AppException.NotFound("Ünite");
        if (dto.LessonPageId is { } p && !await db.LessonPages.AnyAsync(x => x.Id == p)) throw AppException.NotFound("Sayfa");

        var e = new Homework
        {
            ClassId = classId, Title = dto.Title, Description = dto.Description ?? "", DueAtUtc = due,
            UnitId = dto.UnitId, LessonPageId = dto.LessonPageId, MaxScore = dto.MaxScore, CreatedBy = tenant.RequireUserId()
        };
        db.Homeworks.Add(e);
        await db.SaveChangesAsync();
        return ToDto(e, null);
    }

    public async Task<List<HomeworkDto>> ListAsync(Guid classId)
    {
        var me = tenant.RequireUserId();
        if (tenant.IsInRole(Roles.Student)) await access.RequireStudentInClassAsync(classId, me);
        else await access.RequireManageAsync(classId);

        var list = await db.Homeworks.Where(h => h.ClassId == classId).OrderByDescending(h => h.DueAtUtc).ToListAsync();
        Dictionary<Guid, HomeworkSubmission> mine = [];
        if (tenant.IsInRole(Roles.Student))
        {
            var ids = list.Select(h => h.Id).ToList();
            mine = await db.HomeworkSubmissions.Where(s => s.StudentId == me && ids.Contains(s.HomeworkId))
                .ToDictionaryAsync(s => s.HomeworkId);
        }
        return list.Select(h => ToDto(h, mine.TryGetValue(h.Id, out var s) ? ToSub(s, null) : null)).ToList();
    }

    /// <summary>Student submits (or re-submits until graded). Late submissions are flagged.</summary>
    public async Task<SubmissionDto> SubmitAsync(Guid homeworkId, SubmitHomeworkDto dto)
    {
        var me = tenant.RequireUserId();
        var hw = await db.Homeworks.FirstOrDefaultAsync(h => h.Id == homeworkId) ?? throw AppException.NotFound("Ödev");
        await access.RequireStudentInClassAsync(hw.ClassId, me);

        var now = Utc.Now;
        var sub = await db.HomeworkSubmissions.FirstOrDefaultAsync(s => s.HomeworkId == homeworkId && s.StudentId == me);
        if (sub is null)
        {
            sub = new HomeworkSubmission { HomeworkId = homeworkId, StudentId = me };
            db.HomeworkSubmissions.Add(sub);
        }
        else if (sub.GradedAtUtc is not null) throw AppException.Conflict("Not verilmiş ödev tekrar teslim edilemez.");

        sub.Content = dto.Content;
        sub.AttachmentUrl = dto.AttachmentUrl;
        sub.SubmittedAtUtc = now;
        sub.IsLate = now > hw.DueAtUtc;
        await db.SaveChangesAsync();
        await streaks.RecordActivityAsync(me);
        return ToSub(sub, null);
    }

    public async Task<List<SubmissionDto>> ListSubmissionsAsync(Guid homeworkId)
    {
        var hw = await db.Homeworks.FirstOrDefaultAsync(h => h.Id == homeworkId) ?? throw AppException.NotFound("Ödev");
        await access.RequireManageAsync(hw.ClassId);
        var rows = await (from s in db.HomeworkSubmissions
                          where s.HomeworkId == homeworkId
                          join u in db.Users on s.StudentId equals u.Id
                          orderby u.FullName
                          select new { s, u.FullName }).ToListAsync();
        return rows.Select(r => ToSub(r.s, r.FullName)).ToList();
    }

    public async Task<SubmissionDto> GradeAsync(Guid submissionId, GradeSubmissionDto dto)
    {
        var sub = await db.HomeworkSubmissions.FirstOrDefaultAsync(s => s.Id == submissionId) ?? throw AppException.NotFound("Teslim");
        var hw = await db.Homeworks.FirstAsync(h => h.Id == sub.HomeworkId);
        await access.RequireManageAsync(hw.ClassId);
        if (dto.Score > hw.MaxScore) throw AppException.BadRequest($"Puan en fazla {hw.MaxScore} olabilir.");

        sub.Score = dto.Score;
        sub.Feedback = dto.Feedback;
        sub.GradedAtUtc = Utc.Now;
        sub.GradedBy = tenant.RequireUserId();
        await db.SaveChangesAsync();
        return ToSub(sub, null);
    }

    private static HomeworkDto ToDto(Homework h, SubmissionDto? mine) =>
        new(h.Id, h.ClassId, h.Title, h.Description, h.UnitId, h.LessonPageId, h.DueAtUtc, h.MaxScore, mine);

    private static SubmissionDto ToSub(HomeworkSubmission s, string? name) =>
        new(s.Id, s.HomeworkId, s.StudentId, name, s.Content, s.AttachmentUrl, s.SubmittedAtUtc, s.IsLate, s.Score, s.Feedback, s.GradedAtUtc);
}
