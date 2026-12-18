using System.ComponentModel.DataAnnotations;

namespace Lingua.Api.Modules.Academic;

public record CreateLanguageDto([Required] TargetLang Code, [Required, MaxLength(100)] string Name);
public record LanguageDto(Guid Id, TargetLang Code, string Name);

public record CreateLevelDto([Required, MaxLength(100)] string Name, int OrderNo);
public record LevelDto(Guid Id, Guid LanguageId, string Name, int OrderNo);

public record CreateUnitDto([Required, MaxLength(200)] string Title, int OrderNo);
public record UnitDto(Guid Id, Guid LevelId, string Title, int OrderNo);

public record LessonPageRequest(
    [Range(1, int.MaxValue)] int PageNo,
    [Required, MaxLength(200)] string Title,
    string ContentMarkdown,
    List<string>? ExampleSentences,
    List<string>? AttachmentUrls,
    string? AudioUrl,
    bool IsPreClassRequired);

public record LessonPageDto(
    Guid Id, Guid UnitId, int PageNo, string Title, string ContentMarkdown,
    List<string> ExampleSentences, List<string> AttachmentUrls, string? AudioUrl,
    bool IsPreClassRequired, bool? IsCompletedByMe);

public record StudentReadinessDto(Guid StudentId, string FullName, int RequiredPages, int CompletedPages, bool IsReady, List<Guid> MissingPageIds);
public record ClassReadinessDto(Guid ClassId, Guid? UnitId, int RequiredPages, int ReadyStudents, int TotalStudents, List<StudentReadinessDto> Students);

public record CreateClassDto([Required, MaxLength(150)] string Name, Guid LanguageId, Guid? LevelId, Guid? TeacherId);
public record ClassDto(Guid Id, string Name, Guid LanguageId, Guid? LevelId, Guid TeacherId);
public record ClassStudentDto(Guid Id, string FullName, string Email);
public record ClassStudentHistoryDto(Guid EnrollmentId, Guid StudentId, string FullName, string Email, EnrollmentStatus Status,
    DateTime EnrolledAtUtc, DateTime? LeftAtUtc, Guid? TransferredToClassId, string? TransferredToClassName, string? TransferReason);
public record TransferStudentDto([Required] Guid TargetClassId, [MaxLength(300)] string? Reason);
public record AddStudentDto(Guid StudentId);

public record CreateHomeworkDto(
    [Required, MaxLength(200)] string Title, string Description, DateTimeOffset DueAt,
    Guid? UnitId, Guid? LessonPageId, [Range(1, 1000)] decimal MaxScore = 100);
public record HomeworkDto(Guid Id, Guid ClassId, string Title, string Description, Guid? UnitId, Guid? LessonPageId,
    DateTime DueAtUtc, decimal MaxScore, SubmissionDto? MySubmission);

public record SubmitHomeworkDto([Required] string Content, string? AttachmentUrl);
public record GradeSubmissionDto([Range(0, 1000)] decimal Score, string? Feedback);
public record SubmissionDto(Guid Id, Guid HomeworkId, Guid StudentId, string? StudentName, string Content, string? AttachmentUrl,
    DateTime SubmittedAtUtc, bool IsLate, decimal? Score, string? Feedback, DateTime? GradedAtUtc);
