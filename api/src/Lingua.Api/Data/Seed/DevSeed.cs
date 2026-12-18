using Lingua.Api.Common;
using Lingua.Api.Modules.Academic;
using Lingua.Api.Modules.Auth;
using Lingua.Api.Modules.Communication;
using Lingua.Api.Modules.Settings;
using Lingua.Api.Modules.Tenants;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Data.Seed;

/// <summary>Development-only demo accounts and sample class so every role can log in immediately. Idempotent.</summary>
public static class DevSeed
{
    private static readonly Guid DemoTenantId = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid EnLangId = Guid.Parse("22222222-2222-2222-2222-222222222221");
    private static readonly Guid A1LevelId = Guid.Parse("22222222-2222-2222-2222-222222222222");
    private static readonly Guid Unit1Id = Guid.Parse("22222222-2222-2222-2222-222222222223");
    private static readonly Guid DemoClassId = Guid.Parse("33333333-3333-3333-3333-333333333331");

    public static async Task SeedAsync(AppDbContext db, ITenantContextSetter tenantSetter)
    {
        if (await db.Users.IgnoreQueryFilters().AnyAsync(u => u.Email == "admin@lingua.dev")) return;

        var tenant = new Tenant { Id = DemoTenantId, Name = "Lingua Demo Akademi", Slug = "demo-akademi", SmsCredit = 500, IsActive = true };
        db.Tenants.Add(tenant);

        User Make(string email, string name, string role, Guid? tid)
        {
            var u = new User { Email = email, FullName = name, Role = role, TenantId = tid, IsActive = true };
            u.PasswordHash = AuthService.HashPassword(u, "Demo123!");
            return u;
        }

        var admin = Make("admin@lingua.dev", "Platform Yöneticisi", Roles.SuperAdmin, null);
        var director = Make("director@lingua.dev", "Ahmet Yılmaz (Müdür)", Roles.Director, DemoTenantId);
        var teacher = Make("teacher@lingua.dev", "Elif Demir (Öğretmen)", Roles.Teacher, DemoTenantId);
        var student = Make("student@lingua.dev", "Can Kaya (Öğrenci)", Roles.Student, DemoTenantId);
        var parent = Make("parent@lingua.dev", "Ayşe Kaya (Veli)", Roles.Parent, DemoTenantId);
        db.Users.AddRange(admin, director, teacher, student, parent);
        await db.SaveChangesAsync();

        tenantSetter.Use(DemoTenantId, Roles.Director);
        db.ParentStudents.Add(new ParentStudent { ParentUserId = parent.Id, StudentUserId = student.Id });
        db.Languages.Add(new Language { Id = EnLangId, Code = TargetLang.EN, Name = "İngilizce" });
        db.Levels.Add(new Level { Id = A1LevelId, LanguageId = EnLangId, Name = "A1", OrderNo = 1 });
        db.Units.Add(new Unit { Id = Unit1Id, LevelId = A1LevelId, Title = "Unit 1: Daily Basics", OrderNo = 1 });
        db.LessonPages.Add(new LessonPage
        {
            UnitId = Unit1Id, PageNo = 1, Title = "Temel Selamlaşma & İsimler",
            ContentMarkdown = "### Merhaba!\nBu derste günlük temel kelimeleri ve **to be** fiilini öğreneceğiz.\n\n- `I am` (Ben ...)\n- `She is` (O ...)",
            ExampleSentences = ["I eat an apple.", "She is my friend.", "The cat is small."],
            IsPreClassRequired = true, CreatedBy = teacher.Id
        });
        db.Classes.Add(new SchoolClass { Id = DemoClassId, Name = "EN-A1 Sabah", LanguageId = EnLangId, LevelId = A1LevelId, TeacherId = teacher.Id });
        db.ClassChatSettings.Add(new ClassChatSettings { ClassId = DemoClassId });
        db.ClassStudents.Add(new ClassStudent { ClassId = DemoClassId, StudentId = student.Id });
        await db.SaveChangesAsync();
        await DefaultLanguageSeeder.EnsureForTenantAsync(db, DemoTenantId);
    }
}
