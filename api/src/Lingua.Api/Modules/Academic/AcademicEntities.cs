using Lingua.Api.Common;

namespace Lingua.Api.Modules.Academic;

public enum TargetLang { EN, DE, FR, RU, AR, ES }

public class Language : TenantEntity
{
    public TargetLang Code { get; set; }
    public string Name { get; set; } = "";
    public bool IsActive { get; set; } = true;
    public int SortOrder { get; set; }
    public List<Level> Levels { get; set; } = [];
}

public class Level : TenantEntity
{
    public Guid LanguageId { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public int OrderNo { get; set; }
    public bool IsActive { get; set; } = true;
    public List<Unit> Units { get; set; } = [];
}

public class Unit : TenantEntity
{
    public Guid LevelId { get; set; }
    public Level? Level { get; set; }
    public string Title { get; set; } = "";
    public int OrderNo { get; set; }
    public List<LessonPage> Pages { get; set; } = [];
}

public class LessonPage : TenantEntity
{
    public Guid UnitId { get; set; }
    public Unit? Unit { get; set; }
    public int PageNo { get; set; }
    public string Title { get; set; } = "";
    /// <summary>Rich text / markdown topic summary.</summary>
    public string ContentMarkdown { get; set; } = "";
    public List<string> ExampleSentences { get; set; } = [];
    /// <summary>Extra file / image URLs.</summary>
    public List<string> AttachmentUrls { get; set; } = [];
    public string? AudioUrl { get; set; }
    /// <summary>"Derse gelmeden çalış".</summary>
    public bool IsPreClassRequired { get; set; }
    public Guid CreatedBy { get; set; }
}

public class LessonPageProgress : TenantEntity
{
    public Guid LessonPageId { get; set; }
    public Guid StudentId { get; set; }
    public DateTime CompletedAtUtc { get; set; } = DateTime.UtcNow;
}

public class SchoolClass : TenantEntity
{
    public string Name { get; set; } = "";
    public Guid LanguageId { get; set; }
    public Guid? LevelId { get; set; }
    public Guid TeacherId { get; set; }
}

public enum EnrollmentStatus { Active, Removed, Transferred }

public class ClassStudent : TenantEntity
{
    public Guid ClassId { get; set; }
    public Guid StudentId { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime EnrolledAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? LeftAtUtc { get; set; }
    public EnrollmentStatus Status { get; set; } = EnrollmentStatus.Active;
    public Guid? TransferredToClassId { get; set; }
    public string? TransferReason { get; set; }
}

public class Homework : TenantEntity
{
    public Guid ClassId { get; set; }
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public Guid? UnitId { get; set; }
    public Guid? LessonPageId { get; set; }
    public DateTime DueAtUtc { get; set; }
    public decimal MaxScore { get; set; } = 100;
    public Guid CreatedBy { get; set; }
    public List<HomeworkSubmission> Submissions { get; set; } = [];
}

public class HomeworkSubmission : TenantEntity
{
    public Guid HomeworkId { get; set; }
    public Guid StudentId { get; set; }
    public string Content { get; set; } = "";
    public string? AttachmentUrl { get; set; }
    public DateTime SubmittedAtUtc { get; set; } = DateTime.UtcNow;
    public bool IsLate { get; set; }
    public decimal? Score { get; set; }
    public string? Feedback { get; set; }
    public DateTime? GradedAtUtc { get; set; }
    public Guid? GradedBy { get; set; }
}
