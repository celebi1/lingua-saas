using System.Reflection;
using System.Text.Json;
using Lingua.Api.Common;
using Lingua.Api.Modules.Academic;
using Lingua.Api.Modules.Attendance;
using Lingua.Api.Modules.Auth;
using Lingua.Api.Modules.Exams;
using Lingua.Api.Modules.Games;
using Lingua.Api.Modules.Communication;
using Lingua.Api.Modules.Compliance;
using Lingua.Api.Modules.Crm;
using Lingua.Api.Modules.Finance;
using Lingua.Api.Modules.Reports;
using Lingua.Api.Modules.Scheduling;
using Lingua.Api.Modules.Settings;
using Lingua.Api.Modules.Tenants;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options, ITenantContext tenant) : DbContext(options)
{
    public DbSet<Tenant> Tenants => Set<Tenant>();
    public DbSet<User> Users => Set<User>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<PasswordResetCode> PasswordResetCodes => Set<PasswordResetCode>();
    public DbSet<ParentStudent> ParentStudents => Set<ParentStudent>();

    public DbSet<AttendanceSession> AttendanceSessions => Set<AttendanceSession>();
    public DbSet<AttendanceRecord> AttendanceRecords => Set<AttendanceRecord>();

    public DbSet<Language> Languages => Set<Language>();
    public DbSet<Level> Levels => Set<Level>();
    public DbSet<Unit> Units => Set<Unit>();
    public DbSet<LessonPage> LessonPages => Set<LessonPage>();
    public DbSet<LessonPageProgress> LessonPageProgresses => Set<LessonPageProgress>();
    public DbSet<SchoolClass> Classes => Set<SchoolClass>();
    public DbSet<ClassStudent> ClassStudents => Set<ClassStudent>();
    public DbSet<Homework> Homeworks => Set<Homework>();
    public DbSet<HomeworkSubmission> HomeworkSubmissions => Set<HomeworkSubmission>();

    public DbSet<Exam> Exams => Set<Exam>();
    public DbSet<ExamQuestion> ExamQuestions => Set<ExamQuestion>();
    public DbSet<ExamOption> ExamOptions => Set<ExamOption>();
    public DbSet<ExamAttempt> ExamAttempts => Set<ExamAttempt>();
    public DbSet<ExamAnswer> ExamAnswers => Set<ExamAnswer>();

    public DbSet<WordSet> WordSets => Set<WordSet>();
    public DbSet<VocabularyItem> VocabularyItems => Set<VocabularyItem>();
    public DbSet<GrammarItem> GrammarItems => Set<GrammarItem>();
    public DbSet<ClassGameAssignment> ClassGameAssignments => Set<ClassGameAssignment>();
    public DbSet<GameSession> GameSessions => Set<GameSession>();
    public DbSet<GameSessionItem> GameSessionItems => Set<GameSessionItem>();
    public DbSet<SrsState> SrsStates => Set<SrsState>();
    public DbSet<StudentLanguageProfile> StudentLanguageProfiles => Set<StudentLanguageProfile>();
    public DbSet<StudentStreak> StudentStreaks => Set<StudentStreak>();
    public DbSet<LiveArenaSession> LiveArenaSessions => Set<LiveArenaSession>();
    public DbSet<LiveArenaParticipant> LiveArenaParticipants => Set<LiveArenaParticipant>();

    public DbSet<ClassChatSettings> ClassChatSettings => Set<ClassChatSettings>();
    public DbSet<ChatMessage> ChatMessages => Set<ChatMessage>();
    public DbSet<AvailabilitySlot> AvailabilitySlots => Set<AvailabilitySlot>();
    public DbSet<Appointment> Appointments => Set<Appointment>();
    public DbSet<AppNotification> AppNotifications => Set<AppNotification>();
    public DbSet<UserDeviceToken> UserDeviceTokens => Set<UserDeviceToken>();
    public DbSet<NotificationDeliveryLog> NotificationDeliveryLogs => Set<NotificationDeliveryLog>();

    public DbSet<StudentContract> StudentContracts => Set<StudentContract>();
    public DbSet<Installment> Installments => Set<Installment>();
    public DbSet<PaymentTransaction> PaymentTransactions => Set<PaymentTransaction>();

    public DbSet<ClassroomRoom> ClassroomRooms => Set<ClassroomRoom>();
    public DbSet<ScheduleSlot> ScheduleSlots => Set<ScheduleSlot>();
    public DbSet<MakeupLesson> MakeupLessons => Set<MakeupLesson>();
    public DbSet<TenantNotificationSettings> TenantNotificationSettings => Set<TenantNotificationSettings>();
    public DbSet<SmsLog> SmsLogs => Set<SmsLog>();

    public DbSet<PlacementTest> PlacementTests => Set<PlacementTest>();
    public DbSet<PlacementQuestion> PlacementQuestions => Set<PlacementQuestion>();
    public DbSet<Lead> Leads => Set<Lead>();
    public DbSet<StudentCertificate> StudentCertificates => Set<StudentCertificate>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<ConsentRecord> ConsentRecords => Set<ConsentRecord>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        // Global TenantId query filter on every ITenantEntity. Only SuperAdmin bypasses it.
        var method = typeof(AppDbContext).GetMethod(nameof(ApplyTenantFilter), BindingFlags.NonPublic | BindingFlags.Instance)!;
        foreach (var et in b.Model.GetEntityTypes().Where(t => typeof(ITenantEntity).IsAssignableFrom(t.ClrType)).ToList())
            method.MakeGenericMethod(et.ClrType).Invoke(this, [b]);

        b.Entity<Tenant>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
            e.Property(x => x.SmsSettingsJson).HasColumnType("jsonb");
            e.Property(x => x.LogoUrl).HasMaxLength(500);
            e.Property(x => x.PrimaryColorHex).HasMaxLength(7);
            e.Property(x => x.PlanName).HasMaxLength(60);
            e.Property(x => x.SmsQuotaResetMonth).HasMaxLength(7);
        });

        // ---- Settings ----
        b.Entity<TenantNotificationSettings>(e =>
        {
            e.HasIndex(x => x.TenantId).IsUnique();
            e.Property(x => x.SmsProvider).HasConversion<string>().HasMaxLength(20);
        });
        b.Entity<SmsLog>(e =>
        {
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.PhoneNumber).HasMaxLength(40);
            e.Property(x => x.EventType).HasMaxLength(40);
            e.HasIndex(x => new { x.TenantId, x.CreatedAtUtc });
        });

        // ---- Compliance ----
        b.Entity<AuditLog>(e =>
        {
            e.Property(x => x.EntityName).HasMaxLength(64);
            e.Property(x => x.EntityId).HasMaxLength(64);
            e.Property(x => x.Action).HasMaxLength(16);
            e.Property(x => x.OldValuesJson).HasColumnType("jsonb");
            e.Property(x => x.NewValuesJson).HasColumnType("jsonb");
            e.Property(x => x.IpAddress).HasMaxLength(64);
            e.HasIndex(x => new { x.TenantId, x.CreatedAtUtc });
            e.HasIndex(x => x.EntityName);
            e.HasQueryFilter(x => tenant.IsSuperAdmin || x.TenantId == tenant.TenantId);
        });
        b.Entity<ConsentRecord>(e =>
        {
            e.Property(x => x.ConsentType).HasMaxLength(40);
            e.Property(x => x.Version).HasMaxLength(20);
            e.Property(x => x.IpAddress).HasMaxLength(64);
            e.HasIndex(x => new { x.UserId, x.ConsentType, x.Version });
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // ---- CRM & Reports ----
        b.Entity<PlacementTest>(e =>
        {
            e.Property(x => x.Language).HasConversion<string>().HasMaxLength(2);
            e.Property(x => x.PublicSlug).HasMaxLength(100);
            e.HasIndex(x => x.PublicSlug).IsUnique();
            e.OwnsMany(x => x.LevelBands, o => o.ToJson("LevelBands"));
            e.HasMany(x => x.Questions).WithOne().HasForeignKey(x => x.PlacementTestId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<PlacementQuestion>(e =>
        {
            e.Property(x => x.Points).HasPrecision(8, 2);
            e.HasIndex(x => new { x.PlacementTestId, x.OrderNo }).IsUnique();
        });
        b.Entity<Lead>(e =>
        {
            e.Property(x => x.TargetLanguage).HasConversion<string>().HasMaxLength(2);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.ScorePercent).HasPrecision(5, 2);
            e.HasIndex(x => new { x.TenantId, x.Status });
        });
        b.Entity<StudentCertificate>(e =>
        {
            e.Property(x => x.VerificationCode).HasMaxLength(32);
            e.HasIndex(x => x.VerificationCode).IsUnique();
            e.Property(x => x.Language).HasConversion<string>().HasMaxLength(2);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
        });

        // ---- Finance ----
        b.Entity<StudentContract>(e =>
        {
            e.Property(x => x.TotalAmount).HasPrecision(12, 2);
            e.Property(x => x.DiscountAmount).HasPrecision(12, 2);
            e.Property(x => x.DownPayment).HasPrecision(12, 2);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SchoolClass>().WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.SetNull);
            e.HasMany(x => x.Installments).WithOne().HasForeignKey(x => x.ContractId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<Installment>(e =>
        {
            e.Property(x => x.Amount).HasPrecision(12, 2);
            e.Property(x => x.PaidAmount).HasPrecision(12, 2);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.HasIndex(x => new { x.ContractId, x.InstallmentNo }).IsUnique();
            e.HasIndex(x => new { x.Status, x.DueDateUtc });
        });
        b.Entity<PaymentTransaction>(e =>
        {
            e.Property(x => x.Amount).HasPrecision(12, 2);
            e.Property(x => x.Method).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.ReceiptNo).HasMaxLength(40);
            e.HasIndex(x => x.ReceiptNo);
            e.HasOne<Installment>().WithMany().HasForeignKey(x => x.InstallmentId).OnDelete(DeleteBehavior.Restrict);
        });

        // ---- Scheduling ----
        b.Entity<ClassroomRoom>(e => e.HasIndex(x => new { x.TenantId, x.Name }).IsUnique());
        b.Entity<ScheduleSlot>(e =>
        {
            e.HasIndex(x => new { x.TenantId, x.DayOfWeek, x.TeacherId });
            e.HasIndex(x => new { x.TenantId, x.DayOfWeek, x.RoomId });
            e.HasOne<SchoolClass>().WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.TeacherId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ClassroomRoom>().WithMany().HasForeignKey(x => x.RoomId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<MakeupLesson>(e =>
        {
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SchoolClass>().WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.TeacherId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ClassroomRoom>().WithMany().HasForeignKey(x => x.RoomId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<RefreshToken>(e =>
        {
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<PasswordResetCode>(e =>
        {
            e.Property(x => x.CodeHash).HasMaxLength(128);
            e.Property(x => x.PlainCodeForDirector).HasMaxLength(10);
            e.HasIndex(x => new { x.UserId, x.CodeHash });
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // ---- Attendance ----
        b.Entity<AttendanceSession>(e =>
        {
            e.HasIndex(x => new { x.ClassId, x.LessonAtUtc });
            e.HasOne<SchoolClass>().WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Records).WithOne().HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<AttendanceRecord>(e =>
        {
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.HasIndex(x => new { x.SessionId, x.StudentId }).IsUnique();
            e.HasIndex(x => x.StudentId);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<User>(e =>
        {
            e.HasIndex(x => x.Email).IsUnique();
            e.HasQueryFilter(x => tenant.IsSuperAdmin || x.TenantId == tenant.TenantId);
        });
        b.Entity<ParentStudent>().HasIndex(x => new { x.ParentUserId, x.StudentUserId }).IsUnique();

        // ---- Academic ----
        b.Entity<Language>(e =>
        {
            e.Property(x => x.Code).HasConversion<string>().HasMaxLength(2);
            e.HasIndex(x => new { x.TenantId, x.Code }).IsUnique();
            e.HasMany(x => x.Levels).WithOne().HasForeignKey(x => x.LanguageId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<Level>(e =>
        {
            e.HasMany(x => x.Units).WithOne(x => x.Level).HasForeignKey(x => x.LevelId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<Unit>(e =>
        {
            e.HasMany(x => x.Pages).WithOne(x => x.Unit).HasForeignKey(x => x.UnitId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<LessonPage>(e =>
        {
            e.HasIndex(x => new { x.UnitId, x.PageNo }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.IsPreClassRequired });
        });
        b.Entity<LessonPageProgress>(e =>
        {
            e.HasIndex(x => new { x.LessonPageId, x.StudentId }).IsUnique();
            e.HasOne<LessonPage>().WithMany().HasForeignKey(x => x.LessonPageId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SchoolClass>(e =>
        {
            e.HasOne<Language>().WithMany().HasForeignKey(x => x.LanguageId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Level>().WithMany().HasForeignKey(x => x.LevelId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.TeacherId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<ClassStudent>(e =>
        {
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.HasIndex(x => new { x.ClassId, x.StudentId }).IsUnique().HasFilter("\"IsActive\" = true");
            e.HasQueryFilter(x => (tenant.IsSuperAdmin || x.TenantId == tenant.TenantId) && x.IsActive);
            e.HasOne<SchoolClass>().WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<Homework>(e =>
        {
            e.Property(x => x.MaxScore).HasPrecision(8, 2);
            e.HasOne<SchoolClass>().WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Submissions).WithOne().HasForeignKey(x => x.HomeworkId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<HomeworkSubmission>(e =>
        {
            e.Property(x => x.Score).HasPrecision(8, 2);
            e.HasIndex(x => new { x.HomeworkId, x.StudentId }).IsUnique();
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
        });

        // ---- Communication ----
        b.Entity<ClassChatSettings>(e =>
        {
            e.HasIndex(x => x.ClassId).IsUnique();
            e.HasOne<SchoolClass>().WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<ChatMessage>(e =>
        {
            e.Property(x => x.Body).HasMaxLength(2000);
            e.Property(x => x.SenderRole).HasMaxLength(20);
            e.HasIndex(x => new { x.ClassId, x.CreatedAtUtc });
            e.HasOne<SchoolClass>().WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.SenderId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<AvailabilitySlot>(e =>
        {
            e.HasIndex(x => new { x.OwnerId, x.StartsAtUtc });
            e.HasOne<User>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<Appointment>(e =>
        {
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Note).HasMaxLength(500);
            e.Property(x => x.ResponseNote).HasMaxLength(500);
            // A slot can have only one live (Requested/Approved) appointment → race-safe double booking guard.
            e.HasIndex(x => x.SlotId).IsUnique().HasFilter("\"Status\" IN ('Requested','Approved')");
            e.HasIndex(x => new { x.OwnerId, x.StartsAtUtc });
            e.HasIndex(x => x.ParentId);
            e.HasOne<AvailabilitySlot>().WithMany().HasForeignKey(x => x.SlotId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<AppNotification>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.CreatedAtUtc });
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<UserDeviceToken>(e =>
        {
            e.Property(x => x.Token).HasMaxLength(512);
            e.Property(x => x.Platform).HasMaxLength(20);
            e.HasIndex(x => x.Token).IsUnique();
            e.HasIndex(x => x.UserId);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<NotificationDeliveryLog>(e =>
        {
            e.Property(x => x.Channel).HasMaxLength(16);
            e.Property(x => x.Provider).HasMaxLength(32);
            e.Property(x => x.Status).HasMaxLength(16);
            e.Property(x => x.PayloadJson).HasColumnType("jsonb");
            e.HasIndex(x => new { x.TenantId, x.SentAtUtc });
        });

        // ---- Games ----
        b.Entity<WordSet>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(150);
            e.Property(x => x.Language).HasConversion<string>().HasMaxLength(2);
            e.Property(x => x.Level).HasMaxLength(10);
            e.HasIndex(x => new { x.TenantId, x.Language });
            e.HasMany(x => x.Items).WithOne().HasForeignKey(x => x.WordSetId).OnDelete(DeleteBehavior.SetNull);
        });
        // TenantId NULL = Global Pool (SuperAdmin-managed, visible to all tenants).
        b.Entity<VocabularyItem>(e =>
        {
            e.Property(x => x.Language).HasConversion<string>().HasMaxLength(2);
            e.Property(x => x.Level).HasMaxLength(10);
            e.HasIndex(x => new { x.Language, x.Level, x.UnitNo });
            e.HasIndex(x => x.TenantId);
            e.HasIndex(x => x.WordSetId);
            e.HasQueryFilter(x => x.TenantId == null || tenant.IsSuperAdmin || x.TenantId == tenant.TenantId);
        });
        b.Entity<GrammarItem>(e =>
        {
            e.Property(x => x.Language).HasConversion<string>().HasMaxLength(2);
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Level).HasMaxLength(10);
            e.OwnsOne(x => x.Payload, o => o.ToJson("Payload"));
            e.HasIndex(x => new { x.Language, x.Level, x.UnitNo, x.Kind });
            e.HasIndex(x => x.TenantId);
            e.HasQueryFilter(x => x.TenantId == null || tenant.IsSuperAdmin || x.TenantId == tenant.TenantId);
        });
        b.Entity<ClassGameAssignment>(e =>
        {
            e.Property(x => x.Language).HasConversion<string>().HasMaxLength(2);
            e.Property(x => x.MinSuccessPercent).HasPrecision(5, 2);
            e.HasOne<SchoolClass>().WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<GameSession>(e =>
        {
            e.Property(x => x.Mode).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Language).HasConversion<string>().HasMaxLength(2);
            e.Property(x => x.SuccessPercent).HasPrecision(5, 2);
            e.HasIndex(x => new { x.ClassId, x.CompletedAtUtc });
            e.HasIndex(x => new { x.AssignmentId, x.StudentId });
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SchoolClass>().WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne<ClassGameAssignment>().WithMany().HasForeignKey(x => x.AssignmentId).OnDelete(DeleteBehavior.SetNull);
            e.HasMany(x => x.Items).WithOne().HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<GameSessionItem>(e =>
        {
            e.Property(x => x.ItemKind).HasConversion<string>().HasMaxLength(20);
            e.HasIndex(x => new { x.SessionId, x.OrderNo }).IsUnique();
            e.HasIndex(x => new { x.ItemKind, x.ItemId });
        });
        b.Entity<SrsState>(e =>
        {
            e.HasIndex(x => new { x.StudentId, x.VocabularyItemId }).IsUnique();
            e.HasIndex(x => new { x.StudentId, x.DueAtUtc });
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<VocabularyItem>().WithMany().HasForeignKey(x => x.VocabularyItemId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<StudentLanguageProfile>(e =>
        {
            e.Property(x => x.LanguageCode).HasConversion<string>().HasMaxLength(2);
            e.Property(x => x.CurrentLevel).HasMaxLength(10);
            e.Property(x => x.PreferredDifficulty).HasConversion<string>().HasMaxLength(16);
            e.HasIndex(x => new { x.StudentId, x.LanguageCode }).IsUnique();
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<StudentStreak>(e =>
        {
            e.HasIndex(x => x.StudentId).IsUnique();
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<LiveArenaSession>(e =>
        {
            e.Property(x => x.JoinPin).HasMaxLength(6);
            e.Property(x => x.Language).HasConversion<string>().HasMaxLength(2);
            e.Property(x => x.Level).HasMaxLength(10);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.SourceType).HasConversion<string>().HasMaxLength(16);
            e.HasIndex(x => x.JoinPin).IsUnique().HasFilter("\"Status\" <> 'Finished'");
            e.HasOne<SchoolClass>().WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.HostTeacherId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Participants).WithOne().HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<LiveArenaParticipant>(e =>
        {
            e.HasIndex(x => new { x.SessionId, x.StudentId }).IsUnique();
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
        });

        // ---- Exams ----
        b.Entity<Exam>(e =>
        {
            e.HasOne<SchoolClass>().WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Questions).WithOne().HasForeignKey(x => x.ExamId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<ExamQuestion>(e =>
        {
            e.Property(x => x.Mode).HasConversion<string>().HasMaxLength(10);
            e.Property(x => x.CorrectOptionKey).HasMaxLength(1);
            e.Property(x => x.Points).HasPrecision(8, 2);
            e.HasIndex(x => new { x.ExamId, x.OrderNo }).IsUnique();
            e.HasIndex(x => x.UnitId);
            e.ToTable(t => t.HasCheckConstraint("CK_ExamQuestions_OptionCount", "\"OptionCount\" BETWEEN 2 AND 5"));
            e.HasOne<Unit>().WithMany().HasForeignKey(x => x.UnitId).OnDelete(DeleteBehavior.SetNull);
            e.HasMany(x => x.Options).WithOne().HasForeignKey(x => x.QuestionId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<ExamOption>(e =>
        {
            e.Property(x => x.OptionKey).HasMaxLength(1);
            e.HasIndex(x => new { x.QuestionId, x.OptionKey }).IsUnique();
        });
        b.Entity<ExamAttempt>(e =>
        {
            e.Property(x => x.Score).HasPrecision(8, 2);
            e.Property(x => x.MaxScore).HasPrecision(8, 2);
            e.HasIndex(x => new { x.ExamId, x.StudentId }).IsUnique();
            e.HasOne<Exam>().WithMany().HasForeignKey(x => x.ExamId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Answers).WithOne().HasForeignKey(x => x.AttemptId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<ExamAnswer>(e =>
        {
            e.Property(x => x.SelectedOptionKey).HasMaxLength(1);
            e.HasIndex(x => new { x.AttemptId, x.QuestionId }).IsUnique();
            e.HasOne<ExamQuestion>().WithMany().HasForeignKey(x => x.QuestionId).OnDelete(DeleteBehavior.Cascade);
        });
    }

    private void ApplyTenantFilter<T>(ModelBuilder b) where T : class, ITenantEntity
    {
        b.Entity<T>().HasIndex(x => x.TenantId);
        b.Entity<T>().HasQueryFilter(x => tenant.IsSuperAdmin || x.TenantId == tenant.TenantId);
    }

    private static readonly HashSet<string> AuditedEntities =
        [nameof(AttendanceRecord), nameof(ExamAttempt), nameof(Installment), nameof(PaymentTransaction), nameof(User), nameof(ClassChatSettings), nameof(ClassStudent)];
    private static readonly HashSet<string> SensitiveProps = ["PasswordHash", "TokenHash"];

    /// <summary>Internal-only flag for startup/system seeders running without an HTTP user context. Never set on normal HTTP requests.</summary>
    public bool BypassTenantGuard { get; set; }

    public override Task<int> SaveChangesAsync(CancellationToken ct = default)
    {
        foreach (var entry in ChangeTracker.Entries<ITenantEntity>().Where(e => e.State == EntityState.Added))
        {
            if (entry.Entity.TenantId == Guid.Empty)
                entry.Entity.TenantId = tenant.RequireTenantId();
            else if (!BypassTenantGuard && !tenant.IsSuperAdmin && entry.Entity.TenantId != tenant.TenantId)
                throw AppException.Forbidden("Başka bir kuruma kayıt yazılamaz.");
        }

        // Capture automatic audit logs for critical entities (never log sensitive hashes or AuditLog itself).
        var pendingAudits = new List<AuditLog>();
        foreach (var entry in ChangeTracker.Entries().ToList())
        {
            if (entry.Entity is AuditLog) continue;
            if (entry.State is not (EntityState.Added or EntityState.Modified or EntityState.Deleted)) continue;
            var name = entry.Entity.GetType().Name;
            if (!AuditedEntities.Contains(name)) continue;

            var oldDict = new Dictionary<string, object?>();
            var newDict = new Dictionary<string, object?>();
            foreach (var prop in entry.Properties)
            {
                if (SensitiveProps.Contains(prop.Metadata.Name)) continue;
                if (entry.State == EntityState.Added) newDict[prop.Metadata.Name] = prop.CurrentValue;
                else if (entry.State == EntityState.Deleted) oldDict[prop.Metadata.Name] = prop.OriginalValue;
                else if (prop.IsModified && !Equals(prop.OriginalValue, prop.CurrentValue))
                {
                    oldDict[prop.Metadata.Name] = prop.OriginalValue;
                    newDict[prop.Metadata.Name] = prop.CurrentValue;
                }
            }
            if (entry.State == EntityState.Modified && newDict.Count == 0) continue;

            var entityId = entry.Properties.FirstOrDefault(p => p.Metadata.IsPrimaryKey())?.CurrentValue?.ToString() ?? "";
            var entityTenantId = entry.Entity is ITenantEntity te ? te.TenantId : (entry.Entity as User)?.TenantId ?? tenant.TenantId;

            pendingAudits.Add(new AuditLog
            {
                TenantId = entityTenantId == Guid.Empty ? tenant.TenantId : entityTenantId,
                UserId = tenant.UserId,
                UserRole = tenant.Role,
                EntityName = name,
                EntityId = entityId,
                Action = entry.State.ToString(),
                OldValuesJson = oldDict.Count > 0 ? JsonSerializer.Serialize(oldDict) : null,
                NewValuesJson = newDict.Count > 0 ? JsonSerializer.Serialize(newDict) : null,
                IpAddress = tenant.IpAddress,
                CreatedAtUtc = Utc.Now
            });
        }
        if (pendingAudits.Count > 0) AuditLogs.AddRange(pendingAudits);

        return base.SaveChangesAsync(ct);
    }
}
