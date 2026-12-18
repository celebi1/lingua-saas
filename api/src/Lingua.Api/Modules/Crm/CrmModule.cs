using System.ComponentModel.DataAnnotations;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Modules.Academic;
using Lingua.Api.Modules.Auth;
using Lingua.Api.Modules.Finance;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QRCoder;

namespace Lingua.Api.Modules.Crm;

public enum LeadStatus { New, Contacted, TrialScheduled, Enrolled, Lost }

public class LevelBand
{
    public decimal MinScore { get; set; }
    public decimal MaxScore { get; set; }
    public string LevelName { get; set; } = "";
}

// ---------- Entities ----------
public class PlacementTest : TenantEntity
{
    public string Title { get; set; } = "";
    public TargetLang Language { get; set; }
    public string PublicSlug { get; set; } = "";
    public int DurationMinutes { get; set; } = 10;
    public bool IsActive { get; set; } = true;
    public List<LevelBand> LevelBands { get; set; } =
    [
        new() { MinScore = 0, MaxScore = 30, LevelName = "A1" },
        new() { MinScore = 30.01m, MaxScore = 60, LevelName = "A2" },
        new() { MinScore = 60.01m, MaxScore = 85, LevelName = "B1" },
        new() { MinScore = 85.01m, MaxScore = 100, LevelName = "B2" },
    ];
    public List<PlacementQuestion> Questions { get; set; } = [];
}

public class PlacementQuestion : TenantEntity
{
    public Guid PlacementTestId { get; set; }
    public int OrderNo { get; set; }
    public string Text { get; set; } = "";
    public List<string> Options { get; set; } = [];
    public int CorrectIndex { get; set; }
    public decimal Points { get; set; } = 1;
}

public class Lead : TenantEntity
{
    public string FullName { get; set; } = "";
    public string Phone { get; set; } = "";
    public string? Email { get; set; }
    public string? ParentPhone { get; set; }
    public TargetLang TargetLanguage { get; set; }
    public Guid? PlacementTestId { get; set; }
    public decimal? ScorePercent { get; set; }
    public string? RecommendedLevel { get; set; }
    public LeadStatus Status { get; set; } = LeadStatus.New;
    public string? Notes { get; set; }
    public Guid? ConvertedStudentId { get; set; }
    public DateTime? ConvertedAtUtc { get; set; }
}

// ---------- DTOs ----------
public record CreatePlacementTestDto(
    [Required, MaxLength(200)] string Title,
    TargetLang Language,
    [MaxLength(100)] string? PublicSlug,
    [Range(1, 180)] int DurationMinutes = 10,
    List<LevelBand>? LevelBands = null);

public record CreatePlacementQuestionDto(
    [Required, MaxLength(1000)] string Text,
    [Required, MinLength(2), MaxLength(5)] List<string> Options,
    [Range(0, 4)] int CorrectIndex,
    [Range(0.1, 100)] decimal Points = 1);

public record PlacementQuestionDto(Guid Id, int OrderNo, string Text, List<string> Options, int? CorrectIndex, decimal Points);
public record PlacementTestDto(Guid Id, string Title, TargetLang Language, string PublicSlug, int DurationMinutes, bool IsActive,
    List<LevelBand> LevelBands, List<PlacementQuestionDto> Questions, DateTime CreatedAtUtc);

public record PublicPlacementTestDto(Guid Id, string TenantName, string? TenantLogoUrl, string PrimaryColorHex,
    string Title, TargetLang Language, string PublicSlug, int DurationMinutes, List<PlacementQuestionDto> Questions);

public record PlacementAnswerInput([Required] Guid QuestionId, [Range(0, 4)] int SelectedIndex);
public record SubmitPlacementDto(
    [Required, MaxLength(150)] string FullName,
    [Required, MaxLength(40)] string Phone,
    [EmailAddress, MaxLength(200)] string? Email,
    [MaxLength(40)] string? ParentPhone,
    [Required] List<PlacementAnswerInput> Answers);

public record PlacementResultDto(Guid LeadId, string TenantName, decimal ScorePercent, int CorrectCount, int TotalQuestions, string RecommendedLevel);

public record CreateLeadDto(
    [Required, MaxLength(150)] string FullName, [Required, MaxLength(40)] string Phone,
    [EmailAddress, MaxLength(200)] string? Email, [MaxLength(40)] string? ParentPhone,
    TargetLang TargetLanguage, [MaxLength(2000)] string? Notes);
public record UpdateLeadDto([Required] LeadStatus Status, [MaxLength(2000)] string? Notes);

public record ConvertLeadDto(
    [Required, EmailAddress, MaxLength(200)] string Email,
    [Required, MinLength(6), MaxLength(100)] string Password,
    Guid? ClassId,
    bool CreateContract = false,
    decimal TotalAmount = 0, decimal DiscountAmount = 0, decimal DownPayment = 0,
    int InstallmentCount = 1, DateTimeOffset? FirstDueDate = null);

public record LeadDto(
    Guid Id, string FullName, string Phone, string? Email, string? ParentPhone,
    TargetLang TargetLanguage, Guid? PlacementTestId, string? PlacementTestTitle,
    decimal? ScorePercent, string? RecommendedLevel, LeadStatus Status, string? Notes,
    Guid? ConvertedStudentId, DateTime? ConvertedAtUtc, DateTime CreatedAtUtc);

public record ConvertLeadResultDto(LeadDto Lead, UserDto Student, ContractDto? Contract);

// ---------- Service ----------
public class CrmService(AppDbContext db, ITenantContext tenant, ITenantContextSetter tenantSetter,
    AuthService auth, ClassService classService, FinanceService finance)
{
    public async Task<List<PlacementTestDto>> ListTestsAsync()
    {
        var list = await db.PlacementTests.Include(t => t.Questions.OrderBy(q => q.OrderNo))
            .OrderByDescending(t => t.CreatedAtUtc).ToListAsync();
        return list.Select(t => ToDto(t, true)).ToList();
    }

    public async Task<PlacementTestDto> CreateTestAsync(CreatePlacementTestDto dto)
    {
        var baseSlug = string.IsNullOrWhiteSpace(dto.PublicSlug)
            ? $"{dto.Language.ToString().ToLowerInvariant()}-{Guid.NewGuid().ToString("N")[..8]}"
            : string.Concat(dto.PublicSlug.Trim().ToLowerInvariant().Select(c => char.IsLetterOrDigit(c) || c == '-' ? c : '-'));
        if (await db.PlacementTests.IgnoreQueryFilters().AnyAsync(t => t.PublicSlug == baseSlug))
            throw AppException.Conflict("Bu kamu bağlantısı (slug) zaten kullanılıyor.");

        var e = new PlacementTest
        {
            Title = dto.Title.Trim(), Language = dto.Language, PublicSlug = baseSlug,
            DurationMinutes = dto.DurationMinutes, IsActive = true
        };
        if (dto.LevelBands is { Count: > 0 }) e.LevelBands = dto.LevelBands;
        db.PlacementTests.Add(e);
        await db.SaveChangesAsync();
        return ToDto(e, true);
    }

    public async Task<PlacementTestDto> ToggleTestAsync(Guid id)
    {
        var t = await db.PlacementTests.Include(x => x.Questions).FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("STS testi");
        t.IsActive = !t.IsActive;
        await db.SaveChangesAsync();
        return ToDto(t, true);
    }

    public async Task<PlacementQuestionDto> AddQuestionAsync(Guid testId, CreatePlacementQuestionDto dto)
    {
        var t = await db.PlacementTests.FirstOrDefaultAsync(x => x.Id == testId) ?? throw AppException.NotFound("STS testi");
        var opts = dto.Options.Select(o => o.Trim()).Where(o => o.Length > 0).ToList();
        if (opts.Count is < 2 or > 5) throw AppException.BadRequest("Soru 2 ile 5 arasında şık içermelidir.");
        if (dto.CorrectIndex >= opts.Count) throw AppException.BadRequest("Doğru şık indeksi geçersiz.");

        var order = (await db.PlacementQuestions.Where(q => q.PlacementTestId == testId).MaxAsync(q => (int?)q.OrderNo) ?? 0) + 1;
        var q = new PlacementQuestion { PlacementTestId = t.Id, OrderNo = order, Text = dto.Text.Trim(), Options = opts, CorrectIndex = dto.CorrectIndex, Points = dto.Points };
        db.PlacementQuestions.Add(q);
        await db.SaveChangesAsync();
        return new(q.Id, q.OrderNo, q.Text, q.Options, q.CorrectIndex, q.Points);
    }

    public async Task DeleteQuestionAsync(Guid questionId)
    {
        var q = await db.PlacementQuestions.FirstOrDefaultAsync(x => x.Id == questionId) ?? throw AppException.NotFound("Soru");
        db.PlacementQuestions.Remove(q);
        await db.SaveChangesAsync();
    }

    public async Task<string> GetSlugAsync(Guid testId)
        => (await db.PlacementTests.FirstOrDefaultAsync(t => t.Id == testId) ?? throw AppException.NotFound("STS testi")).PublicSlug;

    // ---- Public (unauthenticated) ----
    public async Task<PublicPlacementTestDto> GetPublicTestAsync(string slug)
    {
        var s = slug.Trim().ToLowerInvariant();
        var t = await db.PlacementTests.IgnoreQueryFilters().Include(x => x.Questions.OrderBy(q => q.OrderNo))
            .FirstOrDefaultAsync(x => x.PublicSlug == s && x.IsActive) ?? throw AppException.NotFound("Seviye tespit sınavı");
        var tenantInfo = await db.Tenants.FirstAsync(x => x.Id == t.TenantId);
        return new(t.Id, tenantInfo.Name, tenantInfo.LogoUrl,
            string.IsNullOrWhiteSpace(tenantInfo.PrimaryColorHex) ? "#4F46E5" : tenantInfo.PrimaryColorHex,
            t.Title, t.Language, t.PublicSlug, t.DurationMinutes,
            t.Questions.OrderBy(q => q.OrderNo).Select(q => new PlacementQuestionDto(q.Id, q.OrderNo, q.Text, q.Options, null, q.Points)).ToList());
    }

    public async Task<PlacementResultDto> SubmitPublicTestAsync(string slug, SubmitPlacementDto dto)
    {
        var s = slug.Trim().ToLowerInvariant();
        var t = await db.PlacementTests.IgnoreQueryFilters().Include(x => x.Questions)
            .FirstOrDefaultAsync(x => x.PublicSlug == s && x.IsActive) ?? throw AppException.NotFound("Seviye tespit sınavı");
        var tenantInfo = await db.Tenants.FirstAsync(x => x.Id == t.TenantId);
        if (!tenantInfo.IsActive) throw AppException.NotFound("Seviye tespit sınavı");

        // Establish tenant context from the resolved test (never from client input).
        tenantSetter.Use(t.TenantId, "Public");

        var given = dto.Answers.GroupBy(a => a.QuestionId).ToDictionary(g => g.Key, g => g.Last().SelectedIndex);
        decimal earned = 0; decimal total = 0; int correct = 0;
        foreach (var q in t.Questions)
        {
            total += q.Points;
            if (given.TryGetValue(q.Id, out var sel) && sel == q.CorrectIndex)
            {
                earned += q.Points;
                correct++;
            }
        }
        var pct = total == 0 ? 0m : Math.Round(earned * 100m / total, 1);
        var band = t.LevelBands.FirstOrDefault(b => pct >= b.MinScore && pct <= b.MaxScore)
                   ?? t.LevelBands.OrderByDescending(b => b.MaxScore).FirstOrDefault();
        var level = band?.LevelName ?? (pct <= 30 ? "A1" : pct <= 60 ? "A2" : pct <= 85 ? "B1" : "B2");

        var lead = new Lead
        {
            TenantId = t.TenantId, FullName = dto.FullName.Trim(), Phone = dto.Phone.Trim(),
            Email = dto.Email?.Trim().ToLowerInvariant(), ParentPhone = dto.ParentPhone?.Trim(),
            TargetLanguage = t.Language, PlacementTestId = t.Id, ScorePercent = pct,
            RecommendedLevel = level, Status = LeadStatus.New
        };
        db.Leads.Add(lead);
        await db.SaveChangesAsync();

        return new(lead.Id, tenantInfo.Name, pct, correct, t.Questions.Count, level);
    }

    // ---- Leads ----
    public async Task<List<LeadDto>> ListLeadsAsync(LeadStatus? status)
    {
        var q = db.Leads.AsQueryable();
        if (status is { } st) q = q.Where(l => l.Status == st);
        var list = await q.OrderByDescending(l => l.CreatedAtUtc).Take(200).ToListAsync();
        var tIds = list.Where(l => l.PlacementTestId != null).Select(l => l.PlacementTestId!.Value).Distinct().ToList();
        var tTitles = await db.PlacementTests.Where(t => tIds.Contains(t.Id)).ToDictionaryAsync(t => t.Id, t => t.Title);
        return list.Select(l => ToLead(l, l.PlacementTestId is { } id ? tTitles.GetValueOrDefault(id) : null)).ToList();
    }

    public async Task<LeadDto> CreateLeadAsync(CreateLeadDto dto)
    {
        var l = new Lead
        {
            FullName = dto.FullName.Trim(), Phone = dto.Phone.Trim(), Email = dto.Email?.Trim().ToLowerInvariant(),
            ParentPhone = dto.ParentPhone?.Trim(), TargetLanguage = dto.TargetLanguage, Notes = dto.Notes?.Trim()
        };
        db.Leads.Add(l);
        await db.SaveChangesAsync();
        return ToLead(l, null);
    }

    public async Task<LeadDto> UpdateLeadAsync(Guid id, UpdateLeadDto dto)
    {
        var l = await db.Leads.FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("Aday");
        l.Status = dto.Status;
        l.Notes = dto.Notes?.Trim();
        await db.SaveChangesAsync();
        var title = l.PlacementTestId is { } tid ? await db.PlacementTests.Where(t => t.Id == tid).Select(t => t.Title).FirstOrDefaultAsync() : null;
        return ToLead(l, title);
    }

    /// <summary>One-click convert lead → Student account (+ optional class enrollment & initial finance contract).</summary>
    public async Task<ConvertLeadResultDto> ConvertLeadAsync(Guid id, ConvertLeadDto dto)
    {
        var l = await db.Leads.FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("Aday");
        if (l.ConvertedStudentId is not null) throw AppException.Conflict("Bu aday zaten öğrenciye dönüştürülmüş.");

        var student = await auth.CreateUserAsync(new CreateUserDto(dto.Email, dto.Password, l.FullName, l.Phone, Roles.Student, tenant.TenantId));
        if (dto.ClassId is { } cid) await classService.AddStudentAsync(cid, student.Id);

        ContractDto? contract = null;
        if (dto.CreateContract && dto.TotalAmount > 0)
        {
            contract = await finance.CreateContractAsync(new CreateContractDto(
                student.Id, dto.ClassId, $"{l.TargetLanguage} {l.RecommendedLevel ?? ""}".Trim(),
                dto.TotalAmount, dto.DiscountAmount, dto.DownPayment, dto.InstallmentCount,
                dto.FirstDueDate ?? DateTimeOffset.UtcNow.AddDays(7), $"CRM kaydından oluşturuldu ({l.Id})"));
        }

        l.Status = LeadStatus.Enrolled;
        l.ConvertedStudentId = student.Id;
        l.ConvertedAtUtc = Utc.Now;
        await db.SaveChangesAsync();

        var title = l.PlacementTestId is { } tid ? await db.PlacementTests.Where(t => t.Id == tid).Select(t => t.Title).FirstOrDefaultAsync() : null;
        return new(ToLead(l, title), student, contract);
    }

    public static byte[] RenderQrPng(string content, int pixelsPerModule = 10)
    {
        using var gen = new QRCodeGenerator();
        using var data = gen.CreateQrCode(content, QRCodeGenerator.ECCLevel.Q);
        using var qr = new PngByteQRCode(data);
        return qr.GetGraphic(pixelsPerModule);
    }

    private static PlacementTestDto ToDto(PlacementTest t, bool includeAnswers) => new(
        t.Id, t.Title, t.Language, t.PublicSlug, t.DurationMinutes, t.IsActive, t.LevelBands,
        t.Questions.OrderBy(q => q.OrderNo).Select(q => new PlacementQuestionDto(q.Id, q.OrderNo, q.Text, q.Options, includeAnswers ? q.CorrectIndex : null, q.Points)).ToList(),
        t.CreatedAtUtc);

    private static LeadDto ToLead(Lead l, string? testTitle) => new(
        l.Id, l.FullName, l.Phone, l.Email, l.ParentPhone, l.TargetLanguage, l.PlacementTestId, testTitle,
        l.ScorePercent, l.RecommendedLevel, l.Status, l.Notes, l.ConvertedStudentId, l.ConvertedAtUtc, l.CreatedAtUtc);
}

// ---------- Controllers ----------
[ApiController, Authorize(Roles = Roles.Director), Route("api/v1/crm")]
public class CrmController(CrmService svc, IConfiguration cfg) : ControllerBase
{
    [HttpGet("placement-tests")] public async Task<IActionResult> Tests() => Ok(await svc.ListTestsAsync());
    [HttpPost("placement-tests")] public async Task<IActionResult> CreateTest(CreatePlacementTestDto dto) => Ok(await svc.CreateTestAsync(dto));
    [HttpPut("placement-tests/{id:guid}/toggle")] public async Task<IActionResult> Toggle(Guid id) => Ok(await svc.ToggleTestAsync(id));
    [HttpPost("placement-tests/{id:guid}/questions")] public async Task<IActionResult> AddQuestion(Guid id, CreatePlacementQuestionDto dto) => Ok(await svc.AddQuestionAsync(id, dto));
    [HttpDelete("placement-tests/questions/{questionId:guid}")] public async Task<IActionResult> DeleteQuestion(Guid questionId) { await svc.DeleteQuestionAsync(questionId); return NoContent(); }

    [HttpGet("placement-tests/{id:guid}/qr.png")]
    public async Task<IActionResult> Qr(Guid id)
    {
        var slug = await svc.GetSlugAsync(id);
        var baseUrl = (cfg["Frontend:BaseUrl"] ?? "http://localhost:5173").TrimEnd('/');
        return File(CrmService.RenderQrPng($"{baseUrl}/sts/{slug}"), "image/png");
    }

    [HttpGet("leads")] public async Task<IActionResult> Leads([FromQuery] LeadStatus? status) => Ok(await svc.ListLeadsAsync(status));
    [HttpPost("leads")] public async Task<IActionResult> CreateLead(CreateLeadDto dto) => Ok(await svc.CreateLeadAsync(dto));
    [HttpPut("leads/{id:guid}")] public async Task<IActionResult> UpdateLead(Guid id, UpdateLeadDto dto) => Ok(await svc.UpdateLeadAsync(id, dto));
    [HttpPost("leads/{id:guid}/convert")] public async Task<IActionResult> Convert(Guid id, ConvertLeadDto dto) => Ok(await svc.ConvertLeadAsync(id, dto));
}

[ApiController, AllowAnonymous, Route("api/v1/public/placement")]
public class PublicPlacementController(CrmService svc) : ControllerBase
{
    [HttpGet("{slug}")] public async Task<IActionResult> Get(string slug) => Ok(await svc.GetPublicTestAsync(slug));
    [HttpPost("{slug}/submit")] public async Task<IActionResult> Submit(string slug, SubmitPlacementDto dto) => Ok(await svc.SubmitPublicTestAsync(slug, dto));
}
