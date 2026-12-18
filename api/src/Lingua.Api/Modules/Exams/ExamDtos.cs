using System.ComponentModel.DataAnnotations;

namespace Lingua.Api.Modules.Exams;

public record CreateExamDto([Required, MaxLength(200)] string Title, DateTimeOffset? StartsAt, DateTimeOffset? EndsAt);

/// <summary>multipart/form-data. Text mode: OptionTexts (2-5). Photo mode: Image + OptionCount (2-5).</summary>
public class CreateQuestionForm
{
    [Required] public QuestionMode Mode { get; set; }
    public string? Text { get; set; }
    public IFormFile? Image { get; set; }
    /// <summary>Photo mode only (2,3,4,5). Text mode derives it from OptionTexts.</summary>
    public int? OptionCount { get; set; }
    public List<string>? OptionTexts { get; set; }
    /// <summary>A-E</summary>
    [Required] public string CorrectOptionKey { get; set; } = "";
    [Range(0.01, 1000)] public decimal Points { get; set; } = 1;
    public Guid? UnitId { get; set; }
    [MaxLength(100)] public string? TopicTag { get; set; }
}

public record OptionDto(string Key, string? Text);
public record QuestionDto(Guid Id, int OrderNo, QuestionMode Mode, string? Text, string? ImageUrl, int OptionCount,
    List<OptionDto> Options, Guid? UnitId, string? TopicTag, decimal Points, string? CorrectOptionKey);
public record ExamDto(Guid Id, Guid ClassId, string Title, DateTime? StartsAtUtc, DateTime? EndsAtUtc, bool IsPublished, List<QuestionDto> Questions);
public record ExamSummaryDto(Guid Id, string Title, DateTime? StartsAtUtc, DateTime? EndsAtUtc, bool IsPublished, int QuestionCount);
public record StudentExamSummaryDto(Guid ExamId, Guid ClassId, string ClassName, string Title, DateTime? StartsAtUtc, DateTime? EndsAtUtc,
    bool IsSubmitted, DateTime? SubmittedAtUtc, decimal? Score, decimal? MaxScore, decimal? Percent);
public record ClassExamReportDto(Guid ClassId, string ClassName, int ExamCount, int PublishedCount, int AttemptCount, decimal AveragePercent);

public record AnswerInput([Required] Guid QuestionId, string? SelectedOptionKey);
public record SubmitExamDto([Required] List<AnswerInput> Answers);

public record UnitAnalyticsDto(Guid? UnitId, string UnitTitle, int Total, int Correct, int Wrong, int Unanswered, decimal SuccessPercent);
public record TopicAnalyticsDto(string Topic, int Total, int Correct, int Wrong, int Unanswered, decimal SuccessPercent);
public record QuestionResultDto(Guid QuestionId, int OrderNo, Guid? UnitId, string? SelectedOptionKey, string CorrectOptionKey, bool IsCorrect);

/// <summary>Unit-based correct/wrong analysis for the student and their parent.</summary>
public record ExamAnalyticsDto(
    Guid ExamId, string ExamTitle, Guid StudentId, DateTime SubmittedAtUtc,
    decimal Score, decimal MaxScore, decimal Percent,
    int TotalQuestions, int Correct, int Wrong, int Unanswered,
    List<UnitAnalyticsDto> Units, List<TopicAnalyticsDto> Topics, List<QuestionResultDto> Questions);
