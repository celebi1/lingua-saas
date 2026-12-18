using Lingua.Api.Common;
using Lingua.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Academic;

/// <summary>Shared class-level authorization rules (tenant isolation is already enforced by the global filter).</summary>
public class ClassAccess(AppDbContext db, ITenantContext tenant)
{
    public async Task<SchoolClass> GetClassAsync(Guid classId)
        => await db.Classes.FirstOrDefaultAsync(c => c.Id == classId) ?? throw AppException.NotFound("Sınıf");

    /// <summary>Director (any class in tenant) or the class's own teacher.</summary>
    public async Task<SchoolClass> RequireManageAsync(Guid classId)
    {
        var cls = await GetClassAsync(classId);
        if (tenant.IsInRole(Roles.Director, Roles.SuperAdmin)) return cls;
        if (tenant.IsInRole(Roles.Teacher) && cls.TeacherId == tenant.UserId) return cls;
        throw AppException.Forbidden();
    }

    public async Task RequireStudentInClassAsync(Guid classId, Guid studentId)
    {
        if (!await db.ClassStudents.AnyAsync(x => x.ClassId == classId && x.StudentId == studentId))
            throw AppException.Forbidden("Bu sınıfın öğrencisi değilsiniz.");
    }

    /// <summary>Student themself, their parent, the class teacher or the director.</summary>
    public async Task RequireCanViewStudentAsync(Guid studentId, Guid classId)
    {
        if (tenant.IsInRole(Roles.Student) && tenant.UserId == studentId) return;
        if (tenant.IsInRole(Roles.Parent) &&
            await db.ParentStudents.AnyAsync(p => p.ParentUserId == tenant.UserId && p.StudentUserId == studentId)) return;
        if (tenant.IsInRole(Roles.Teacher, Roles.Director, Roles.SuperAdmin))
        {
            await RequireManageAsync(classId);
            return;
        }
        throw AppException.Forbidden();
    }
}
