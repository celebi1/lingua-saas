using Lingua.Api.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Lingua.Api.Modules.Academic;

[ApiController, Authorize, Route("api/v1/curriculum")]
public class CurriculumController(CurriculumService svc) : ControllerBase
{
    private const string Editors = $"{Roles.Director},{Roles.Teacher}";

    [HttpGet("languages")] public async Task<IActionResult> Languages() => Ok(await svc.ListLanguagesAsync());
    [HttpPost("languages"), Authorize(Roles = Roles.Director)]
    public async Task<IActionResult> CreateLanguage(CreateLanguageDto dto) => Ok(await svc.CreateLanguageAsync(dto));

    [HttpGet("languages/{languageId:guid}/levels")] public async Task<IActionResult> Levels(Guid languageId) => Ok(await svc.ListLevelsAsync(languageId));
    [HttpPost("languages/{languageId:guid}/levels"), Authorize(Roles = Editors)]
    public async Task<IActionResult> CreateLevel(Guid languageId, CreateLevelDto dto) => Ok(await svc.CreateLevelAsync(languageId, dto));

    [HttpGet("levels/{levelId:guid}/units")] public async Task<IActionResult> Units(Guid levelId) => Ok(await svc.ListUnitsAsync(levelId));
    [HttpPost("levels/{levelId:guid}/units"), Authorize(Roles = Editors)]
    public async Task<IActionResult> CreateUnit(Guid levelId, CreateUnitDto dto) => Ok(await svc.CreateUnitAsync(levelId, dto));

    [HttpGet("units/{unitId:guid}/pages")]
    public async Task<IActionResult> Pages(Guid unitId, [FromQuery] bool? preClassOnly) => Ok(await svc.ListPagesAsync(unitId, preClassOnly));
    [HttpPost("units/{unitId:guid}/pages"), Authorize(Roles = Editors)]
    public async Task<IActionResult> CreatePage(Guid unitId, LessonPageRequest dto) => Ok(await svc.CreatePageAsync(unitId, dto));

    [HttpGet("pages/{pageId:guid}")] public async Task<IActionResult> Page(Guid pageId) => Ok(await svc.GetPageAsync(pageId));
    [HttpPut("pages/{pageId:guid}"), Authorize(Roles = Editors)]
    public async Task<IActionResult> UpdatePage(Guid pageId, LessonPageRequest dto) => Ok(await svc.UpdatePageAsync(pageId, dto));

    /// <summary>Student finished the page.</summary>
    [HttpPost("pages/{pageId:guid}/complete"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Complete(Guid pageId) { await svc.CompletePageAsync(pageId); return NoContent(); }

    /// <summary>Teacher: which students in the class are ready for the lesson (completed all pre-class pages).</summary>
    [HttpGet("/api/v1/classes/{classId:guid}/readiness"), Authorize(Roles = Editors)]
    public async Task<IActionResult> Readiness(Guid classId, [FromQuery] Guid? unitId) => Ok(await svc.GetReadinessAsync(classId, unitId));
}

[ApiController, Authorize, Route("api/v1/classes")]
public class ClassesController(ClassService svc, HomeworkService homework) : ControllerBase
{
    [HttpGet] public async Task<IActionResult> Mine() => Ok(await svc.ListMineAsync());

    [HttpPost, Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> Create(CreateClassDto dto) => Ok(await svc.CreateAsync(dto));

    [HttpPut("{classId:guid}"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> Update(Guid classId, CreateClassDto dto) => Ok(await svc.UpdateAsync(classId, dto));

    [HttpGet("{classId:guid}/students"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> Students(Guid classId) => Ok(await svc.ListStudentsAsync(classId));

    [HttpGet("{classId:guid}/students/history"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> StudentHistory(Guid classId) => Ok(await svc.ListStudentHistoryAsync(classId));

    [HttpPost("{classId:guid}/students"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> AddStudent(Guid classId, AddStudentDto dto) { await svc.AddStudentAsync(classId, dto.StudentId); return NoContent(); }

    [HttpPost("{classId:guid}/students/{studentId:guid}/remove"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> RemoveStudent(Guid classId, Guid studentId) { await svc.RemoveStudentAsync(classId, studentId); return NoContent(); }

    [HttpPost("{classId:guid}/students/{studentId:guid}/transfer"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> TransferStudent(Guid classId, Guid studentId, TransferStudentDto dto) { await svc.TransferStudentAsync(classId, studentId, dto); return NoContent(); }

    [HttpGet("{classId:guid}/homework"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher},{Roles.Student}")]
    public async Task<IActionResult> Homework(Guid classId) => Ok(await homework.ListAsync(classId));

    [HttpPost("{classId:guid}/homework"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> CreateHomework(Guid classId, CreateHomeworkDto dto) => Ok(await homework.CreateAsync(classId, dto));
}

[ApiController, Authorize, Route("api/v1/homework")]
public class HomeworkController(HomeworkService svc) : ControllerBase
{
    [HttpPost("{homeworkId:guid}/submit"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Submit(Guid homeworkId, SubmitHomeworkDto dto) => Ok(await svc.SubmitAsync(homeworkId, dto));

    [HttpGet("{homeworkId:guid}/submissions"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> Submissions(Guid homeworkId) => Ok(await svc.ListSubmissionsAsync(homeworkId));

    [HttpPut("submissions/{submissionId:guid}/grade"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> Grade(Guid submissionId, GradeSubmissionDto dto) => Ok(await svc.GradeAsync(submissionId, dto));
}
