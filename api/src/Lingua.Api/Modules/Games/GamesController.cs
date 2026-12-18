using Lingua.Api.Common;
using Lingua.Api.Modules.Academic;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Lingua.Api.Modules.Games;

[ApiController, Authorize, Route("api/v1")]
public class GamesController(GameContentService content, GameSessionService sessions,
    GameAssignmentService assignments, GameReportService reports) : ControllerBase
{
    private const string Editors = $"{Roles.SuperAdmin},{Roles.Director},{Roles.Teacher}";
    private const string Staff = $"{Roles.Director},{Roles.Teacher}";

    // ----- Content pool -----
    [HttpGet("games/vocabulary"), Authorize(Roles = $"{Editors},{Roles.Student}")]
    public async Task<IActionResult> Vocabulary([FromQuery] TargetLang? language, [FromQuery] string? level, [FromQuery] int? unitNo, [FromQuery] Guid? classId, [FromQuery] string? scope, [FromQuery] Guid? wordSetId)
        => Ok(await content.ListVocabularyAsync(language, level, unitNo, classId, scope, wordSetId));

    [HttpPost("games/vocabulary"), Authorize(Roles = Editors)]
    public async Task<IActionResult> CreateVocabulary(CreateVocabularyDto dto) => Ok(await content.CreateVocabularyAsync(dto));

    [HttpPut("games/vocabulary/{id:guid}"), Authorize(Roles = Editors)]
    public async Task<IActionResult> UpdateVocabulary(Guid id, CreateVocabularyDto dto) => Ok(await content.UpdateVocabularyAsync(id, dto));

    [HttpDelete("games/vocabulary/{id:guid}"), Authorize(Roles = Editors)]
    public async Task<IActionResult> DeleteVocabulary(Guid id) { await content.DeleteVocabularyAsync(id); return NoContent(); }

    // ----- Tenant Word Sets -----
    [HttpGet("games/word-sets"), Authorize(Roles = $"{Staff},{Roles.Student}")]
    public async Task<IActionResult> WordSets([FromQuery] TargetLang? language) => Ok(await content.ListWordSetsAsync(language));

    [HttpPost("games/word-sets"), Authorize(Roles = Staff)]
    public async Task<IActionResult> CreateWordSet(CreateWordSetDto dto) => Ok(await content.CreateWordSetAsync(dto));

    [HttpPut("games/word-sets/{id:guid}"), Authorize(Roles = Staff)]
    public async Task<IActionResult> UpdateWordSet(Guid id, CreateWordSetDto dto) => Ok(await content.UpdateWordSetAsync(id, dto));

    [HttpDelete("games/word-sets/{id:guid}"), Authorize(Roles = Staff)]
    public async Task<IActionResult> DeleteWordSet(Guid id) { await content.DeleteWordSetAsync(id); return NoContent(); }

    [HttpGet("games/grammar"), Authorize(Roles = Editors)]
    public async Task<IActionResult> Grammar([FromQuery] TargetLang? language, [FromQuery] string? level, [FromQuery] int? unitNo, [FromQuery] GrammarKind? kind, [FromQuery] Guid? classId)
        => Ok(await content.ListGrammarAsync(language, level, unitNo, kind, classId));

    [HttpPost("games/grammar"), Authorize(Roles = Editors)]
    public async Task<IActionResult> CreateGrammar(CreateGrammarDto dto) => Ok(await content.CreateGrammarAsync(dto));

    // ----- Common session API (5 modes) -----
    /// <summary>Starts a session and returns the questions for the chosen mode.</summary>
    [HttpPost("games/sessions"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Start(StartSessionDto dto) => Ok(await sessions.StartAsync(dto));

    /// <summary>Submits answers; server grades, stores score/XP and updates SRS.</summary>
    [HttpPost("games/sessions/{sessionId:guid}/complete"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Complete(Guid sessionId, CompleteSessionDto dto) => Ok(await sessions.CompleteAsync(sessionId, dto));

    /// <summary>Completes a 2D/3D arcade game run (Runner3D, Meteor3D, BossBattle2D, BubbleRush2D).</summary>
    [HttpPost("games/complete"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> CompleteArcade(CompleteArcadeGameDto dto) => Ok(await sessions.CompleteArcadeAsync(dto));

    [HttpGet("games/arcade-bests"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> ArcadeBests() => Ok(await sessions.GetMyArcadeBestsAsync());

    // ----- Assignments -----
    [HttpGet("classes/{classId:guid}/game-assignments"), Authorize(Roles = $"{Staff},{Roles.Student}")]
    public async Task<IActionResult> Assignments(Guid classId) => Ok(await assignments.ListAsync(classId));

    [HttpPost("classes/{classId:guid}/game-assignments"), Authorize(Roles = Staff)]
    public async Task<IActionResult> CreateAssignment(Guid classId, CreateGameAssignmentDto dto) => Ok(await assignments.CreateAsync(classId, dto));

    [HttpGet("game-assignments/{assignmentId:guid}/progress"), Authorize(Roles = Staff)]
    public async Task<IActionResult> Progress(Guid assignmentId) => Ok(await assignments.GetProgressAsync(assignmentId));

    // ----- Reports -----
    [HttpGet("classes/{classId:guid}/games/struggling-words"), Authorize(Roles = Staff)]
    public async Task<IActionResult> Struggling(Guid classId, [FromQuery] int days = 30, [FromQuery] int top = 20)
        => Ok(await reports.StrugglingWordsAsync(classId, days, top));

    [HttpGet("classes/{classId:guid}/games/leaderboard"), Authorize(Roles = $"{Staff},{Roles.Student}")]
    public async Task<IActionResult> Leaderboard(Guid classId, [FromQuery] int weeksAgo = 0) => Ok(await reports.LeaderboardAsync(classId, weeksAgo));
}
