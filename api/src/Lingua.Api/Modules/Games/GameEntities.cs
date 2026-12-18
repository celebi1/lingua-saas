using Lingua.Api.Common;
using Lingua.Api.Modules.Academic;

namespace Lingua.Api.Modules.Games;

public enum GameMode { Flashcards, MatchBlitz, SentenceBuilder, Cloze, Listening, Runner3D, Meteor3D, BossBattle2D, BubbleRush2D, Tower3D, SentenceBridge2D, SpellingBlitz2D, MemoryFlip2D }
public enum GameDifficulty { Easy, Normal, Hard }
public enum GrammarKind { Cloze, SentenceBuilder }
public enum GameItemKind { Vocabulary, Grammar }

/// <summary>Tenant/teacher-owned custom vocabulary set.</summary>
public class WordSet : TenantEntity
{
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public TargetLang Language { get; set; }
    public string Level { get; set; } = "A1";
    public int UnitNo { get; set; } = 1;
    public Guid CreatedBy { get; set; }
    public List<VocabularyItem> Items { get; set; } = [];
}

/// <summary>
/// Language-independent vocabulary pool entry.
/// TenantId == null → Global Pool (managed by SuperAdmin, visible to every tenant).
/// TenantId set → tenant pool; ClassId/WordSetId set → class/set-specific pool.
/// </summary>
public class VocabularyItem : Entity
{
    public Guid? TenantId { get; set; }
    public Guid? ClassId { get; set; }
    public Guid? WordSetId { get; set; }
    public TargetLang Language { get; set; }
    /// <summary>CEFR level, e.g. A1.</summary>
    public string Level { get; set; } = "A1";
    public int UnitNo { get; set; } = 1;
    public string Word { get; set; } = "";
    public string MeaningTr { get; set; } = "";
    public string ExampleSentence { get; set; } = "";
    /// <summary>Grammar / article tag: der, die, das, le, la, noun, verb, masc, fem ...</summary>
    public string? GrammarTag { get; set; }
    /// <summary>True for AR (right-to-left text).</summary>
    public bool IsRtl { get; set; }
    /// <summary>TTS cache URL.</summary>
    public string? AudioUrl { get; set; }
}

/// <summary>JSONB payload shared by Cloze and Sentence Builder items.</summary>
public class GrammarPayload
{
    public List<string> Tokens { get; set; } = [];
    /// <summary>Cloze only: index of the blanked token.</summary>
    public int? BlankIndex { get; set; }
    /// <summary>Cloze: answer choices. SentenceBuilder: distractor tokens.</summary>
    public List<string> Options { get; set; } = [];
    public string CorrectAnswer { get; set; } = "";
    public string? Explanation { get; set; }
    public string? TranslationTr { get; set; }
}

public class GrammarItem : Entity
{
    public Guid? TenantId { get; set; }
    public Guid? ClassId { get; set; }
    public TargetLang Language { get; set; }
    public string Level { get; set; } = "A1";
    public int UnitNo { get; set; } = 1;
    public GrammarKind Kind { get; set; }
    public GrammarPayload Payload { get; set; } = new();
    public bool IsRtl { get; set; }
}

/// <summary>Teacher assigns a unit-based game task to a class.</summary>
public class ClassGameAssignment : TenantEntity
{
    public Guid ClassId { get; set; }
    public string Title { get; set; } = "";
    public TargetLang Language { get; set; }
    public string Level { get; set; } = "A1";
    public int UnitNo { get; set; } = 1;
    /// <summary>GameMode names.</summary>
    public List<string> Modes { get; set; } = [];
    public decimal MinSuccessPercent { get; set; } = 80;
    public int? MinStars { get; set; }
    public int? TargetScore { get; set; }
    public Guid? WordSetId { get; set; }
    public DateTime DueAtUtc { get; set; }
    public Guid CreatedBy { get; set; }
}

public class GameSession : TenantEntity
{
    public Guid StudentId { get; set; }
    public Guid? ClassId { get; set; }
    public Guid? AssignmentId { get; set; }
    public GameMode Mode { get; set; }
    public TargetLang Language { get; set; }
    public string Level { get; set; } = "A1";
    public int UnitNo { get; set; }
    public DateTime StartedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAtUtc { get; set; }
    public int ItemCount { get; set; }
    public int CorrectCount { get; set; }
    public decimal SuccessPercent { get; set; }
    public int Score { get; set; }
    public int Xp { get; set; }
    public int MaxCombo { get; set; }
    public int Stars { get; set; }
    public int DurationSeconds { get; set; }
    /// <summary>Only set for assignment sessions.</summary>
    public bool? Passed { get; set; }
    public List<GameSessionItem> Items { get; set; } = [];
}

public class GameSessionItem : TenantEntity
{
    public Guid SessionId { get; set; }
    public int OrderNo { get; set; }
    public GameItemKind ItemKind { get; set; }
    public Guid ItemId { get; set; }
    public string? Answer { get; set; }
    /// <summary>Flashcards self rating 0..5.</summary>
    public int? Rating { get; set; }
    public bool? IsCorrect { get; set; }
    public int? TimeMs { get; set; }
}

/// <summary>Per student / per vocabulary item spaced-repetition state (SM-2 variant).</summary>
public class SrsState : TenantEntity
{
    public Guid StudentId { get; set; }
    public Guid VocabularyItemId { get; set; }
    public double EaseFactor { get; set; } = 2.5;
    public int IntervalDays { get; set; }
    public int Repetitions { get; set; }
    public int LapseCount { get; set; }
    public int ReviewCount { get; set; }
    public DateTime DueAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? LastReviewedAtUtc { get; set; }
}

/// <summary>Per-student, per-language level & arcade difficulty preference.</summary>
public class StudentLanguageProfile : TenantEntity
{
    public Guid StudentId { get; set; }
    public TargetLang LanguageCode { get; set; }
    public string CurrentLevel { get; set; } = "A1";
    public GameDifficulty PreferredDifficulty { get; set; } = GameDifficulty.Normal;
    public DateTime? PlacementCompletedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}
