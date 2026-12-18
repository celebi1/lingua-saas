using Lingua.Api.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Lingua.Api.Modules.Exams;

[ApiController, Authorize, Route("api/v1")]
public class ExamsController(ExamService svc) : ControllerBase
{
    private const string Editors = $"{Roles.Director},{Roles.Teacher}";

    [HttpGet("classes/{classId:guid}/exams"), Authorize(Roles = $"{Editors},{Roles.Student}")]
    public async Task<IActionResult> List(Guid classId) => Ok(await svc.ListAsync(classId));

    [HttpPost("classes/{classId:guid}/exams"), Authorize(Roles = Editors)]
    public async Task<IActionResult> Create(Guid classId, CreateExamDto dto) => Ok(await svc.CreateExamAsync(classId, dto));

    [HttpPost("exams/generate-from-vocab"), Authorize(Roles = Editors)]
    public async Task<IActionResult> GenerateFromVocab(GenerateExamFromVocabDto dto) => Ok(await svc.GenerateFromVocabAsync(dto));

    [HttpGet("exams/{examId:guid}"), Authorize(Roles = $"{Editors},{Roles.Student}")]
    public async Task<IActionResult> Get(Guid examId) => Ok(await svc.GetAsync(examId));

    /// <summary>multipart/form-data: text question (OptionTexts 2-5) or photo question (Image + OptionCount 2-5).</summary>
    [HttpPost("exams/{examId:guid}/questions"), Authorize(Roles = Editors), Consumes("multipart/form-data")]
    public async Task<IActionResult> AddQuestion(Guid examId, [FromForm] CreateQuestionForm form, CancellationToken ct)
        => Ok(await svc.AddQuestionAsync(examId, form, ct));

    [HttpPost("exams/{examId:guid}/publish"), Authorize(Roles = Editors)]
    public async Task<IActionResult> Publish(Guid examId) { await svc.PublishAsync(examId); return NoContent(); }

    [HttpPost("exams/{examId:guid}/submit"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Submit(Guid examId, SubmitExamDto dto) => Ok(await svc.SubmitAsync(examId, dto));

    /// <summary>Unit-based correct/wrong report for student (self) or parent (own child) or teacher/director.</summary>
    [HttpGet("exams/{examId:guid}/students/{studentId:guid}/analytics")]
    public async Task<IActionResult> Analytics(Guid examId, Guid studentId) => Ok(await svc.GetAnalyticsAsync(examId, studentId));

    [HttpGet("exams/students/{studentId:guid}")]
    public async Task<IActionResult> ForStudent(Guid studentId) => Ok(await svc.ListForStudentAsync(studentId));

    [HttpGet("exams/report"), Authorize(Roles = Roles.Director)]
    public async Task<IActionResult> Report() => Ok(await svc.ReportAsync());
}
