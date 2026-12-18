using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Modules.Auth;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Academic;

public class ClassService(AppDbContext db, ITenantContext tenant)
{
    public async Task<ClassDto> CreateAsync(CreateClassDto dto)
    {
        var teacherId = tenant.IsInRole(Roles.Teacher) ? tenant.RequireUserId()
            : dto.TeacherId ?? throw AppException.BadRequest("TeacherId zorunludur.");
        if (!await db.Users.AnyAsync(u => u.Id == teacherId && u.Role == Roles.Teacher && u.TenantId == tenant.TenantId))
            throw AppException.BadRequest("Geçerli bir öğretmen seçilmedi.");
        if (!await db.Languages.AnyAsync(l => l.Id == dto.LanguageId)) throw AppException.NotFound("Dil");
        if (dto.LevelId is { } lv && !await db.Levels.AnyAsync(l => l.Id == lv && l.LanguageId == dto.LanguageId))
            throw AppException.BadRequest("Seviye bu dile ait değil.");

        var e = new SchoolClass { Name = dto.Name, LanguageId = dto.LanguageId, LevelId = dto.LevelId, TeacherId = teacherId };
        db.Classes.Add(e);
        // Every class gets its chat room (settings) automatically.
        db.ClassChatSettings.Add(new Communication.ClassChatSettings { ClassId = e.Id });
        await db.SaveChangesAsync();
        return ToDto(e);
    }

    public async Task<ClassDto> UpdateAsync(Guid classId, CreateClassDto dto)
    {
        var e = await db.Classes.FirstOrDefaultAsync(c => c.Id == classId) ?? throw AppException.NotFound("Sınıf");
        if (!tenant.IsInRole(Roles.Director) && e.TeacherId != tenant.UserId) throw AppException.Forbidden();
        var teacherId = tenant.IsInRole(Roles.Director) && dto.TeacherId is { } tid ? tid : e.TeacherId;
        if (!await db.Users.AnyAsync(u => u.Id == teacherId && u.Role == Roles.Teacher && u.TenantId == tenant.TenantId))
            throw AppException.BadRequest("Geçerli bir öğretmen seçilmedi.");
        if (!await db.Languages.AnyAsync(l => l.Id == dto.LanguageId)) throw AppException.NotFound("Dil");
        if (dto.LevelId is { } lv && !await db.Levels.AnyAsync(l => l.Id == lv && l.LanguageId == dto.LanguageId))
            throw AppException.BadRequest("Seviye bu dile ait değil.");

        e.Name = dto.Name.Trim();
        e.LanguageId = dto.LanguageId;
        e.LevelId = dto.LevelId;
        e.TeacherId = teacherId;
        await db.SaveChangesAsync();
        return ToDto(e);
    }

    public async Task AddStudentAsync(Guid classId, Guid studentId)
    {
        var cls = await db.Classes.FirstOrDefaultAsync(c => c.Id == classId) ?? throw AppException.NotFound("Sınıf");
        if (!tenant.IsInRole(Roles.Director) && cls.TeacherId != tenant.UserId) throw AppException.Forbidden();
        if (!await db.Users.AnyAsync(u => u.Id == studentId && u.Role == Roles.Student && u.TenantId == tenant.TenantId))
            throw AppException.BadRequest("Geçerli bir öğrenci seçilmedi.");
        if (await db.ClassStudents.AnyAsync(x => x.ClassId == classId && x.StudentId == studentId)) return;
        db.ClassStudents.Add(new ClassStudent { ClassId = classId, StudentId = studentId });
        await db.SaveChangesAsync();
    }

    public async Task<List<ClassStudentDto>> ListStudentsAsync(Guid classId)
    {
        var cls = await db.Classes.FirstOrDefaultAsync(c => c.Id == classId) ?? throw AppException.NotFound("Sınıf");
        if (!tenant.IsInRole(Roles.Director) && cls.TeacherId != tenant.UserId) throw AppException.Forbidden();
        return await (from cs in db.ClassStudents
                      where cs.ClassId == classId
                      join u in db.Users on cs.StudentId equals u.Id
                      orderby u.FullName
                      select new ClassStudentDto(u.Id, u.FullName, u.Email)).ToListAsync();
    }

    /// <summary>Classes visible to the caller: director all, teacher own, student enrolled.</summary>
    public async Task<List<ClassDto>> ListMineAsync()
    {
        var q = db.Classes.AsQueryable();
        var me = tenant.RequireUserId();
        if (tenant.IsInRole(Roles.Teacher)) q = q.Where(c => c.TeacherId == me);
        else if (tenant.IsInRole(Roles.Student)) q = q.Where(c => db.ClassStudents.Any(s => s.ClassId == c.Id && s.StudentId == me));
        else if (tenant.IsInRole(Roles.Parent))
            q = q.Where(c => db.ClassStudents.Any(s => s.ClassId == c.Id &&
                db.ParentStudents.Any(p => p.ParentUserId == me && p.StudentUserId == s.StudentId)));
        return await q.OrderBy(c => c.Name).Select(c => new ClassDto(c.Id, c.Name, c.LanguageId, c.LevelId, c.TeacherId)).ToListAsync();
    }

    private static ClassDto ToDto(SchoolClass c) => new(c.Id, c.Name, c.LanguageId, c.LevelId, c.TeacherId);
}
