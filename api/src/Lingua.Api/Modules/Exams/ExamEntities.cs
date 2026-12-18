using Lingua.Api.Common;

namespace Lingua.Api.Modules.Exams;

public enum QuestionMode { Text, Photo }

public class Exam : TenantEntity
{
    public Guid ClassId { get; set; }
    public string Title { get; set; } = "";
    public DateTime? StartsAtUtc { get; set; }
    public DateTime? EndsAtUtc { get; set; }
    public bool IsPublished { get; set; }
    public Guid CreatedBy { get; set; }
    public List<ExamQuestion> Questions { get; set; } = [];
}

public class ExamQuestion : TenantEntity
{
    public Guid ExamId { get; set; }
    public int OrderNo { get; set; }
    public QuestionMode Mode { get; set; }
    public string? Text { get; set; }
    public string? ImageUrl { get; set; }
    /// <summary>2..5</summary>
    public int OptionCount { get; set; }
    /// <summary>A..E</summary>
    public string CorrectOptionKey { get; set; } = "A";
    public decimal Points { get; set; } = 1;
    public Guid? UnitId { get; set; }
    public string? TopicTag { get; set; }
    public List<ExamOption> Options { get; set; } = [];
}

public class ExamOption : TenantEntity
{
    public Guid QuestionId { get; set; }
    public string OptionKey { get; set; } = "A";
    /// <summary>Null for photo questions (answer sheet style).</summary>
    public string? Text { get; set; }
}

public class ExamAttempt : TenantEntity
{
    public Guid ExamId { get; set; }
    public Guid StudentId { get; set; }
    public DateTime SubmittedAtUtc { get; set; } = DateTime.UtcNow;
    public decimal Score { get; set; }
    public decimal MaxScore { get; set; }
    public List<ExamAnswer> Answers { get; set; } = [];
}

public class ExamAnswer : TenantEntity
{
    public Guid AttemptId { get; set; }
    public Guid QuestionId { get; set; }
    public string? SelectedOptionKey { get; set; }
    public bool IsCorrect { get; set; }
}
