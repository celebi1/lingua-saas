using System.ComponentModel.DataAnnotations;
using Lingua.Api.Modules.Academic;

namespace Lingua.Api.Modules.Games;

// ---------- Word sets ----------
public record CreateWordSetDto([Required, MaxLength(150)] string Name, [MaxLength(400)] string? Description, TargetLang Language, [Required, MaxLength(10)] string Level, [Range(1, 1000)] int UnitNo = 1);
public record WordSetDto(Guid Id, string Name, string? Description, TargetLang Language, string Level, int UnitNo, int WordCount, DateTime CreatedAtUtc);

// ---------- Content pool ----------
public record CreateVocabularyDto(
    TargetLang Language, [Required, MaxLength(10)] string Level, [Range(1, 1000)] int UnitNo,
    [Required, MaxLength(200)] string Word, [Required, MaxLength(300)] string MeaningTr,
    [Required, MaxLength(500)] string ExampleSentence, [MaxLength(50)] string? GrammarTag,
    string? AudioUrl, bool IsGlobal, Guid? ClassId, Guid? WordSetId = null);

public record VocabularyDto(Guid Id, Guid? TenantId, Guid? ClassId, Guid? WordSetId, TargetLang Language, string Level, int UnitNo, string Word,
    string MeaningTr, string ExampleSentence, string? GrammarTag, bool IsRtl, string? AudioUrl);

public record GrammarPayloadDto(List<string> Tokens, int? BlankIndex, List<string>? Options, string? CorrectAnswer, string? Explanation, string? TranslationTr);
public record CreateGrammarDto(TargetLang Language, [Required, MaxLength(10)] string Level, [Range(1, 1000)] int UnitNo,
    GrammarKind Kind, [Required] GrammarPayloadDto Payload, bool IsGlobal, Guid? ClassId);
public record GrammarDto(Guid Id, Guid? TenantId, Guid? ClassId, TargetLang Language, string Level, int UnitNo, GrammarKind Kind, GrammarPayload Payload, bool IsRtl);

// ---------- Sessions ----------
public record StartSessionDto(
    GameMode Mode, TargetLang Language, [Required, MaxLength(10)] string Level, [Range(1, 1000)] int UnitNo,
    Guid? ClassId, Guid? AssignmentId, [Range(3, 30)] int Count = 10);

/// <summary>One question. Which fields are filled depends on the mode; the correct answer is never included (except TtsText for Listening).</summary>
public record GameQuestionDto(
    int OrderNo, Guid ItemId, GameItemKind Kind, bool IsRtl,
    string? Prompt, string? Back, string? Hint, string? GrammarTag, string? AudioUrl, string? TtsText,
    List<string>? Tokens, int? BlankIndex, List<string>? Options, string? TranslationTr);

public record GameSessionDto(Guid SessionId, GameMode Mode, TargetLang Language, string Level, int UnitNo, Guid? ClassId, Guid? AssignmentId,
    List<GameQuestionDto> Questions);

public record AnswerDto([Required] Guid ItemId, string? Answer, [Range(0, 5)] int? Rating, [Range(0, 3600000)] int? TimeMs);
public record CompleteSessionDto([Required] List<AnswerDto> Answers);

public record ItemResultDto(int OrderNo, Guid ItemId, bool IsCorrect, string? YourAnswer, string CorrectAnswer, string? Explanation);
public record SessionResultDto(Guid SessionId, GameMode Mode, int ItemCount, int CorrectCount, decimal SuccessPercent,
    int Score, int Xp, bool? Passed, decimal? RequiredPercent, List<ItemResultDto> Items);

// ---------- Arcade (2D/3D) ----------
public record CompleteArcadeGameDto(
    GameMode GameType,
    TargetLang Language,
    [Required, MaxLength(10)] string Level,
    [Range(0, 1000)] int UnitNo,
    Guid? ClassId,
    Guid? AssignmentId,
    [Range(0, 10_000_000)] int Score,
    [Range(0, 10_000)] int MaxCombo,
    [Range(0, 3)] int Stars,
    List<Guid>? CorrectWordIds,
    List<Guid>? WrongWordIds,
    [Range(0, 36000)] int DurationSeconds);

public record ArcadeCompleteResultDto(
    Guid SessionId, GameMode GameType, int Score, int Xp, int Stars, int MaxCombo,
    int BestScore, int BestStars, bool? Passed);

public record ArcadeBestDto(GameMode GameType, int BestScore, int BestStars, int PlayCount);

// ---------- Catalog Filters, Profile & Mini-Placement ----------
public record CatalogUnitDto(int UnitNo, int WordCount);
public record CatalogLevelDto(string Level, int WordCount, List<CatalogUnitDto> Units);
public record CatalogFiltersDto(TargetLang LanguageCode, TargetLang? DefaultLanguage, string? DefaultLevel, List<CatalogLevelDto> Levels);

public record StudentLanguageProfileDto(TargetLang LanguageCode, string CurrentLevel, GameDifficulty PreferredDifficulty, DateTime? PlacementCompletedAtUtc);
public record UpdateStudentProfileDto(TargetLang LanguageCode, [Required, MaxLength(10)] string CurrentLevel, GameDifficulty PreferredDifficulty);

public record StartPlacementMiniDto(TargetLang LanguageCode);
public record PlacementMiniQuestionDto(int OrderNo, Guid ItemId, string Level, string Word, bool IsRtl, string? GrammarTag, List<string> Options);
public record PlacementMiniStartResponse(TargetLang LanguageCode, List<PlacementMiniQuestionDto> Questions);
public record PlacementMiniAnswerDto(Guid ItemId, string SelectedMeaning);
public record SubmitPlacementMiniDto(TargetLang LanguageCode, [Required] List<PlacementMiniAnswerDto> Answers);
public record PlacementMiniResultDto(TargetLang LanguageCode, int CorrectCount, int TotalQuestions, decimal Percent, string AssignedLevel, StudentLanguageProfileDto Profile);

// ---------- Assignments ----------
public record CreateGameAssignmentDto(
    [Required, MaxLength(200)] string Title, TargetLang Language, [Required, MaxLength(10)] string Level, [Range(1, 1000)] int UnitNo,
    [Required, MinLength(1)] List<GameMode> Modes, [Range(1, 100)] decimal MinSuccessPercent, DateTimeOffset DueAt,
    [Range(1, 3)] int? MinStars = null, [Range(0, 1_000_000)] int? TargetScore = null, Guid? WordSetId = null);

public record ModeProgressDto(GameMode Mode, decimal BestPercent, bool Passed, int Attempts, int BestScore = 0, int BestStars = 0);
public record StudentProgressDto(Guid StudentId, string FullName, List<ModeProgressDto> Modes, bool Completed);
public record GameAssignmentDto(Guid Id, Guid ClassId, string Title, TargetLang Language, string Level, int UnitNo,
    List<string> Modes, decimal MinSuccessPercent, DateTime DueAtUtc, StudentProgressDto? MyProgress,
    int? MinStars = null, int? TargetScore = null, Guid? WordSetId = null);
public record AssignmentProgressDto(Guid AssignmentId, int CompletedStudents, int TotalStudents, List<StudentProgressDto> Students);

// ---------- Reports ----------
public record StrugglingWordDto(Guid ItemId, string Word, string MeaningTr, int Attempts, int WrongCount, decimal WrongPercent, int StudentsAffected);
public record LeaderboardEntryDto(int Rank, Guid StudentId, string FullName, int Xp, int Sessions, bool IsMe);
public record LeaderboardDto(Guid ClassId, DateTime WeekStartUtc, DateTime WeekEndUtc, List<LeaderboardEntryDto> Entries);
