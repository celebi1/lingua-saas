using System.ComponentModel.DataAnnotations;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using ClosedXML.Excel;
using Hangfire;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Infrastructure.Tts;
using Lingua.Api.Modules.Academic;
using Lingua.Api.Modules.Exams;
using Lingua.Api.Modules.Games;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.AiImport;

// ---------- DTOs ----------
public record ClozeDraftDto(string Sentence, string CorrectAnswer, List<string> Options, string? Explanation = null);

public record VocabularyDraftDto(
    string Word,
    string TranslationTr,
    string? ArticleOrGender,
    string ExampleSentence,
    ClozeDraftDto? ClozeQuestion);

public record VocabularyExtractResponse(string Source, List<VocabularyDraftDto> Drafts, List<string> Warnings);

public record CommitVocabularyDto(
    TargetLang Language,
    [Required, MaxLength(10)] string Level,
    [Range(1, 1000)] int UnitNo,
    bool IsGlobal,
    Guid? ClassId,
    [Required, MinLength(1)] List<VocabularyDraftDto> Drafts);

public record CommitVocabularyResult(int VocabularyCreated, int VocabularySkipped, int GrammarCreated, int TtsJobsQueued);

public record ExamQuestionDraftDto(string Text, List<string> Options, int CorrectIndex, string? TopicTag = null, decimal Points = 1);
public record ExamExtractResponse(string Source, List<ExamQuestionDraftDto> Questions, List<string> Warnings);
public record CommitExamDraftsDto([Required] Guid ExamId, [Required, MinLength(1)] List<ExamQuestionDraftDto> Questions);

public class ImageVocabForm
{
    [Required] public IFormFile Image { get; set; } = null!;
    [Required] public TargetLang Language { get; set; }
    [Required, MaxLength(10)] public string Level { get; set; } = "A1";
}

// ---------- AI Extractor Interface & Providers ----------
public interface IAiContentExtractor
{
    string ProviderName { get; }
    bool IsConfigured { get; }
    Task<string> CompleteJsonWithImageAsync(byte[] imageBytes, string mimeType, string prompt, CancellationToken ct);
}

public class GeminiVisionExtractor(IConfiguration cfg, IHttpClientFactory http) : IAiContentExtractor
{
    public string ProviderName => "Gemini";
    private string? Key => cfg["Ai:Gemini:ApiKey"] ?? Environment.GetEnvironmentVariable("GEMINI_API_KEY");
    private string Model => cfg["Ai:Gemini:Model"] ?? Environment.GetEnvironmentVariable("GEMINI_MODEL") ?? "gemini-2.5-flash";
    public bool IsConfigured => !string.IsNullOrWhiteSpace(Key);

    public async Task<string> CompleteJsonWithImageAsync(byte[] imageBytes, string mimeType, string prompt, CancellationToken ct)
    {
        var url = $"https://generativelanguage.googleapis.com/v1beta/models/{Model}:generateContent?key={Uri.EscapeDataString(Key!.Trim())}";
        var body = new
        {
            contents = new[]
            {
                new
                {
                    parts = new object[]
                    {
                        new { text = prompt },
                        new { inline_data = new { mime_type = mimeType, data = Convert.ToBase64String(imageBytes) } }
                    }
                }
            },
            generationConfig = new { responseMimeType = "application/json", temperature = 0.2 }
        };
        var client = http.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(60);
        using var resp = await client.PostAsJsonAsync(url, body, ct);
        var raw = await resp.Content.ReadAsStringAsync(ct);
        if (!resp.IsSuccessStatusCode)
            throw new AppException(HttpStatusCode.BadGateway, $"Gemini API hatası ({(int)resp.StatusCode}).");

        using var doc = JsonDocument.Parse(raw);
        return doc.RootElement.GetProperty("candidates")[0].GetProperty("content").GetProperty("parts")[0].GetProperty("text").GetString() ?? "{}";
    }
}

public class OpenAiVisionExtractor(IConfiguration cfg, IHttpClientFactory http) : IAiContentExtractor
{
    public string ProviderName => "OpenAi";
    private string? Key => cfg["Ai:OpenAi:ApiKey"] ?? Environment.GetEnvironmentVariable("OPENAI_API_KEY");
    private string Model => cfg["Ai:OpenAi:Model"] ?? Environment.GetEnvironmentVariable("OPENAI_MODEL") ?? "gpt-4o-mini";
    public bool IsConfigured => !string.IsNullOrWhiteSpace(Key);

    public async Task<string> CompleteJsonWithImageAsync(byte[] imageBytes, string mimeType, string prompt, CancellationToken ct)
    {
        var dataUri = $"data:{mimeType};base64,{Convert.ToBase64String(imageBytes)}";
        var body = new
        {
            model = Model,
            temperature = 0.2,
            response_format = new { type = "json_object" },
            messages = new object[]
            {
                new
                {
                    role = "user",
                    content = new object[]
                    {
                        new { type = "text", text = prompt },
                        new { type = "image_url", image_url = new { url = dataUri } }
                    }
                }
            }
        };
        var client = http.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(60);
        using var req = new HttpRequestMessage(HttpMethod.Post, "https://api.openai.com/v1/chat/completions");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Key!.Trim());
        req.Content = JsonContent.Create(body);
        using var resp = await client.SendAsync(req, ct);
        var raw = await resp.Content.ReadAsStringAsync(ct);
        if (!resp.IsSuccessStatusCode)
            throw new AppException(HttpStatusCode.BadGateway, $"OpenAI API hatası ({(int)resp.StatusCode}).");

        using var doc = JsonDocument.Parse(raw);
        return doc.RootElement.GetProperty("choices")[0].GetProperty("message").GetProperty("content").GetString() ?? "{}";
    }
}

// ---------- Service ----------
public class AiImportService(
    AppDbContext db, ITenantContext tenant, ClassAccess access, IBackgroundJobClient jobs,
    IConfiguration cfg, IEnumerable<IAiContentExtractor> extractors)
{
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };
    private static readonly string[] OptionKeys = ["A", "B", "C", "D", "E"];
    private const long MaxImageBytes = 8 * 1024 * 1024;

    private IAiContentExtractor ResolveExtractor()
    {
        var preferred = (cfg["AI_PROVIDER"] ?? Environment.GetEnvironmentVariable("AI_PROVIDER") ?? "Gemini").Trim();
        var match = extractors.FirstOrDefault(e => e.ProviderName.Equals(preferred, StringComparison.OrdinalIgnoreCase) && e.IsConfigured)
                    ?? extractors.FirstOrDefault(e => e.IsConfigured);
        if (match is null)
            throw new AppException(HttpStatusCode.ServiceUnavailable,
                "AI içerik çıkarma servisi yapılandırılmamış. Lütfen GEMINI_API_KEY veya OPENAI_API_KEY ortam değişkenini tanımlayın.");
        return match;
    }

    private static async Task<(byte[] Bytes, string Mime)> ReadImageAsync(IFormFile file, CancellationToken ct)
    {
        if (file.Length == 0 || file.Length > MaxImageBytes)
            throw AppException.BadRequest("Görsel 0 ile 8 MB arasında olmalıdır.");
        var mime = string.IsNullOrWhiteSpace(file.ContentType) ? "image/jpeg" : file.ContentType;
        if (!mime.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
            throw AppException.BadRequest("Yalnızca görsel dosyası yüklenebilir.");
        using var ms = new MemoryStream();
        await file.CopyToAsync(ms, ct);
        return (ms.ToArray(), mime);
    }

    public async Task<VocabularyExtractResponse> ExtractVocabularyFromImageAsync(IFormFile image, TargetLang lang, string level, CancellationToken ct)
    {
        var extractor = ResolveExtractor();
        var (bytes, mime) = await ReadImageAsync(image, ct);
        var prompt = $$"""
            You are a language teacher assistant. Read this textbook page image and extract up to 30 useful vocabulary items for target language {{lang}} (CEFR level {{level}}).
            Return STRICT JSON with shape:
            {
              "items": [
                {
                  "word": "target word (without article)",
                  "translationTr": "Turkish meaning",
                  "articleOrGender": "der/die/das/le/la/el/la/masc/fem/neut/noun/verb or null",
                  "exampleSentence": "short natural example sentence in {{lang}}",
                  "clozeQuestion": {
                    "sentence": "example sentence with ___ replacing the target word",
                    "correctAnswer": "exact word/form in blank",
                    "options": ["correctAnswer", "distractor1", "distractor2"],
                    "explanation": "short Turkish grammar note"
                  }
                }
              ]
            }
            """;

        var json = StripFences(await extractor.CompleteJsonWithImageAsync(bytes, mime, prompt, ct));
        var parsed = JsonSerializer.Deserialize<VocabAiWrapper>(json, JsonOpts);
        var drafts = (parsed?.Items ?? [])
            .Where(x => !string.IsNullOrWhiteSpace(x.Word) && !string.IsNullOrWhiteSpace(x.TranslationTr))
            .Select(x => new VocabularyDraftDto(x.Word.Trim(), x.TranslationTr.Trim(), x.ArticleOrGender?.Trim(),
                string.IsNullOrWhiteSpace(x.ExampleSentence) ? x.Word.Trim() : x.ExampleSentence.Trim(), x.ClozeQuestion))
            .ToList();
        return new(extractor.ProviderName, drafts, drafts.Count == 0 ? ["Görselden kelime okunamadı."] : []);
    }

    public byte[] BuildExcelTemplate()
    {
        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("Kelimeler");
        string[] headers = ["Word", "TranslationTr", "ArticleOrGender", "ExampleSentence", "ClozeSentence", "ClozeAnswer", "ClozeOptions"];
        for (var i = 0; i < headers.Length; i++)
        {
            ws.Cell(1, i + 1).Value = headers[i];
            ws.Cell(1, i + 1).Style.Font.Bold = true;
        }
        ws.Cell(2, 1).Value = "apple";
        ws.Cell(2, 2).Value = "elma";
        ws.Cell(2, 3).Value = "noun";
        ws.Cell(2, 4).Value = "I eat an apple.";
        ws.Cell(2, 5).Value = "I eat an ___.";
        ws.Cell(2, 6).Value = "apple";
        ws.Cell(2, 7).Value = "apple;book;water";
        ws.Columns().AdjustToContents();
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public VocabularyExtractResponse ExtractVocabularyFromExcel(IFormFile file)
    {
        if (file.Length == 0 || file.Length > 5 * 1024 * 1024)
            throw AppException.BadRequest("Dosya 0 ile 5 MB arasında olmalıdır.");
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        var drafts = new List<VocabularyDraftDto>();
        var warnings = new List<string>();

        if (ext == ".csv")
        {
            using var reader = new StreamReader(file.OpenReadStream(), Encoding.UTF8);
            var header = reader.ReadLine();
            var sep = header is not null && header.Contains(';') && !header.Contains(',') ? ';' : ',';
            var lineNo = 1;
            while (!reader.EndOfStream)
            {
                lineNo++;
                var line = reader.ReadLine();
                if (string.IsNullOrWhiteSpace(line)) continue;
                var cols = line.Split(sep).Select(c => c.Trim().Trim('"')).ToArray();
                AddRow(cols, lineNo, drafts, warnings);
            }
        }
        else if (ext == ".xlsx")
        {
            using var wb = new XLWorkbook(file.OpenReadStream());
            var ws = wb.Worksheets.First();
            var lastRow = ws.LastRowUsed()?.RowNumber() ?? 1;
            for (var r = 2; r <= lastRow; r++)
            {
                var cols = Enumerable.Range(1, 7).Select(c => ws.Cell(r, c).GetString().Trim()).ToArray();
                if (cols.All(string.IsNullOrEmpty)) continue;
                AddRow(cols, r, drafts, warnings);
            }
        }
        else throw AppException.BadRequest("Yalnızca .xlsx veya .csv dosyaları desteklenir.");

        return new(ext == ".csv" ? "CSV" : "Excel", drafts, warnings);
    }

    private static void AddRow(string[] cols, int rowNo, List<VocabularyDraftDto> drafts, List<string> warnings)
    {
        string Get(int i) => i < cols.Length ? cols[i].Trim() : "";
        var word = Get(0); var tr = Get(1);
        if (string.IsNullOrEmpty(word) || string.IsNullOrEmpty(tr))
        {
            warnings.Add($"Satır {rowNo}: Word ve TranslationTr zorunlu, atlandı.");
            return;
        }
        var tag = Get(2);
        var example = string.IsNullOrEmpty(Get(3)) ? word : Get(3);
        ClozeDraftDto? cloze = null;
        var cs = Get(4); var ca = Get(5); var co = Get(6);
        if (!string.IsNullOrEmpty(cs) && !string.IsNullOrEmpty(ca))
        {
            var opts = co.Split([';', '|'], StringSplitOptions.RemoveEmptyEntries).Select(x => x.Trim()).Distinct().ToList();
            if (!opts.Contains(ca)) opts.Insert(0, ca);
            if (opts.Count >= 2) cloze = new(cs, ca, opts);
        }
        drafts.Add(new(word, tr, string.IsNullOrEmpty(tag) ? null : tag, example, cloze));
    }

    public async Task<CommitVocabularyResult> CommitVocabularyAsync(CommitVocabularyDto dto)
    {
        Guid? ownerTenant;
        if (dto.IsGlobal)
        {
            if (!tenant.IsSuperAdmin) throw AppException.Forbidden("Global havuza yalnızca SuperAdmin ekleyebilir.");
            ownerTenant = null;
        }
        else
        {
            ownerTenant = tenant.RequireTenantId();
            if (dto.ClassId is { } cid) await access.RequireManageAsync(cid);
        }

        var level = dto.Level.Trim().ToUpperInvariant();
        var existingWords = (await db.VocabularyItems
            .Where(x => x.TenantId == ownerTenant && x.ClassId == dto.ClassId && x.Language == dto.Language && x.Level == level)
            .Select(x => x.Word.ToLower()).ToListAsync()).ToHashSet();

        var createdVocab = new List<VocabularyItem>();
        var skipped = 0; var grammarCreated = 0;

        foreach (var d in dto.Drafts)
        {
            var word = d.Word.Trim(); var tr = d.TranslationTr.Trim();
            if (string.IsNullOrEmpty(word) || string.IsNullOrEmpty(tr)) { skipped++; continue; }
            if (!existingWords.Add(word.ToLowerInvariant())) { skipped++; continue; }

            var v = new VocabularyItem
            {
                TenantId = ownerTenant, ClassId = dto.IsGlobal ? null : dto.ClassId,
                Language = dto.Language, Level = level, UnitNo = dto.UnitNo,
                Word = word, MeaningTr = tr,
                ExampleSentence = string.IsNullOrWhiteSpace(d.ExampleSentence) ? word : d.ExampleSentence.Trim(),
                GrammarTag = d.ArticleOrGender?.Trim(), IsRtl = dto.Language == TargetLang.AR
            };
            db.VocabularyItems.Add(v);
            createdVocab.Add(v);

            if (d.ClozeQuestion is { } c && !string.IsNullOrWhiteSpace(c.Sentence) && !string.IsNullOrWhiteSpace(c.CorrectAnswer))
            {
                var tokens = c.Sentence.Replace("___", $" {c.CorrectAnswer.Trim()} ").Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
                var blankIdx = tokens.FindIndex(t => t.Equals(c.CorrectAnswer.Trim(), StringComparison.OrdinalIgnoreCase));
                var opts = (c.Options ?? []).Select(o => o.Trim()).Where(o => o.Length > 0).Distinct().ToList();
                if (!opts.Contains(c.CorrectAnswer.Trim())) opts.Insert(0, c.CorrectAnswer.Trim());
                if (blankIdx >= 0 && tokens.Count >= 2 && opts.Count >= 2)
                {
                    db.GrammarItems.Add(new GrammarItem
                    {
                        TenantId = ownerTenant, ClassId = dto.IsGlobal ? null : dto.ClassId,
                        Language = dto.Language, Level = level, UnitNo = dto.UnitNo, Kind = GrammarKind.Cloze,
                        IsRtl = dto.Language == TargetLang.AR,
                        Payload = new GrammarPayload
                        {
                            Tokens = tokens, BlankIndex = blankIdx, Options = opts,
                            CorrectAnswer = tokens[blankIdx], Explanation = c.Explanation, TranslationTr = tr
                        }
                    });
                    grammarCreated++;
                }
            }
        }
        await db.SaveChangesAsync();

        foreach (var v in createdVocab)
        {
            var tid = v.TenantId; var id = v.Id;
            jobs.Enqueue<TtsGenerationJob>(j => j.GenerateForVocabularyAsync(tid, id, CancellationToken.None));
        }

        return new(createdVocab.Count, skipped, grammarCreated, createdVocab.Count);
    }

    public async Task<ExamExtractResponse> ExtractExamFromImageAsync(IFormFile image, CancellationToken ct)
    {
        var extractor = ResolveExtractor();
        var (bytes, mime) = await ReadImageAsync(image, ct);
        const string prompt = """
            You are a teacher assistant. Extract multiple-choice questions from this exam page image.
            Each question must have 2 to 5 options.
            Return STRICT JSON:
            {
              "questions": [
                {
                  "text": "question text",
                  "options": ["option A text", "option B text", "option C text", "option D text"],
                  "correctIndex": 0,
                  "topicTag": "optional short topic or null",
                  "points": 1
                }
              ]
            }
            """;
        var json = StripFences(await extractor.CompleteJsonWithImageAsync(bytes, mime, prompt, ct));
        var parsed = JsonSerializer.Deserialize<ExamAiWrapper>(json, JsonOpts);
        var qs = (parsed?.Questions ?? [])
            .Where(q => !string.IsNullOrWhiteSpace(q.Text) && q.Options.Count is >= 2 and <= 5)
            .Select(q => new ExamQuestionDraftDto(q.Text.Trim(), q.Options.Select(o => o.Trim()).ToList(),
                Math.Clamp(q.CorrectIndex, 0, q.Options.Count - 1), q.TopicTag?.Trim(), q.Points > 0 ? q.Points : 1))
            .ToList();
        return new(extractor.ProviderName, qs, qs.Count == 0 ? ["Görselden soru okunamadı."] : []);
    }

    public async Task<int> CommitExamDraftsAsync(CommitExamDraftsDto dto)
    {
        var exam = await db.Exams.FirstOrDefaultAsync(e => e.Id == dto.ExamId) ?? throw AppException.NotFound("Sınav");
        await access.RequireManageAsync(exam.ClassId);
        if (exam.IsPublished) throw AppException.Conflict("Yayınlanmış sınava soru eklenemez.");

        var order = await db.ExamQuestions.Where(q => q.ExamId == exam.Id).MaxAsync(q => (int?)q.OrderNo) ?? 0;
        var added = 0;
        foreach (var d in dto.Questions)
        {
            var opts = d.Options.Select(o => o.Trim()).Where(o => o.Length > 0).Take(5).ToList();
            if (string.IsNullOrWhiteSpace(d.Text) || opts.Count < 2) continue;
            var ci = Math.Clamp(d.CorrectIndex, 0, opts.Count - 1);
            var q = new ExamQuestion
            {
                ExamId = exam.Id, OrderNo = ++order, Mode = QuestionMode.Text, Text = d.Text.Trim(),
                OptionCount = opts.Count, CorrectOptionKey = OptionKeys[ci], Points = d.Points > 0 ? d.Points : 1,
                TopicTag = d.TopicTag?.Trim()
            };
            for (var i = 0; i < opts.Count; i++) q.Options.Add(new ExamOption { OptionKey = OptionKeys[i], Text = opts[i] });
            db.ExamQuestions.Add(q);
            added++;
        }
        await db.SaveChangesAsync();
        return added;
    }

    private static string StripFences(string s)
    {
        var t = s.Trim();
        if (t.StartsWith("```"))
        {
            var firstNl = t.IndexOf('\n');
            if (firstNl > 0) t = t[(firstNl + 1)..];
            if (t.EndsWith("```")) t = t[..^3];
        }
        return t.Trim();
    }

    private record VocabAiWrapper(List<VocabularyDraftDto>? Items);
    private record ExamAiWrapper(List<ExamQuestionDraftDto>? Questions);
}

// ---------- Controller ----------
[ApiController, Authorize, Route("api/v1/ai-import")]
public class AiImportController(AiImportService svc) : ControllerBase
{
    private const string Editors = $"{Roles.SuperAdmin},{Roles.Director},{Roles.Teacher}";

    [HttpPost("vocabulary/from-image"), Authorize(Roles = Editors), Consumes("multipart/form-data")]
    public async Task<IActionResult> VocabFromImage([FromForm] ImageVocabForm form, CancellationToken ct)
        => Ok(await svc.ExtractVocabularyFromImageAsync(form.Image, form.Language, form.Level, ct));

    [HttpGet("vocabulary/template.xlsx"), Authorize(Roles = Editors)]
    public IActionResult Template() => File(svc.BuildExcelTemplate(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "lingua-kelime-sablonu.xlsx");

    [HttpPost("vocabulary/from-excel"), Authorize(Roles = Editors), Consumes("multipart/form-data")]
    public IActionResult VocabFromExcel(IFormFile file) => Ok(svc.ExtractVocabularyFromExcel(file));

    [HttpPost("vocabulary/commit"), Authorize(Roles = Editors)]
    public async Task<IActionResult> CommitVocab(CommitVocabularyDto dto) => Ok(await svc.CommitVocabularyAsync(dto));

    [HttpPost("exam/from-image"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}"), Consumes("multipart/form-data")]
    public async Task<IActionResult> ExamFromImage(IFormFile image, CancellationToken ct) => Ok(await svc.ExtractExamFromImageAsync(image, ct));

    [HttpPost("exam/commit"), Authorize(Roles = $"{Roles.Director},{Roles.Teacher}")]
    public async Task<IActionResult> CommitExam(CommitExamDraftsDto dto) => Ok(new { added = await svc.CommitExamDraftsAsync(dto) });
}
