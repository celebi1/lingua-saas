using System.Security;
using System.Text;
using System.Text.RegularExpressions;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Modules.Academic;
using Lingua.Api.Modules.Exams.Storage;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Infrastructure.Tts;

public interface ITtsGeneratorService
{
    bool IsConfigured { get; }
    Task<byte[]?> SynthesizeMp3Async(string text, TargetLang language, CancellationToken ct = default);
}

/// <summary>Azure Neural TTS REST client with natural voices for EN, DE, FR, RU, AR, ES.</summary>
public class AzureNeuralTtsService(IConfiguration cfg, IHttpClientFactory http, ILogger<AzureNeuralTtsService> log) : ITtsGeneratorService
{
    private static readonly Dictionary<TargetLang, (string Locale, string Voice)> Voices = new()
    {
        [TargetLang.EN] = ("en-US", "en-US-JennyNeural"),
        [TargetLang.DE] = ("de-DE", "de-DE-KatjaNeural"),
        [TargetLang.FR] = ("fr-FR", "fr-FR-DeniseNeural"),
        [TargetLang.RU] = ("ru-RU", "ru-RU-SvetlanaNeural"),
        [TargetLang.AR] = ("ar-SA", "ar-SA-ZariyahNeural"),
        [TargetLang.ES] = ("es-ES", "es-ES-ElviraNeural"),
    };

    private string? Key => cfg["AzureTts:Key"] ?? Environment.GetEnvironmentVariable("AZURE_TTS_KEY");
    private string? Region => cfg["AzureTts:Region"] ?? Environment.GetEnvironmentVariable("AZURE_TTS_REGION");
    public bool IsConfigured => !string.IsNullOrWhiteSpace(Key) && !string.IsNullOrWhiteSpace(Region);

    public async Task<byte[]?> SynthesizeMp3Async(string text, TargetLang language, CancellationToken ct = default)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(text)) return null;
        var (locale, voice) = Voices.GetValueOrDefault(language, Voices[TargetLang.EN]);
        var escaped = SecurityElement.Escape(text.Trim()) ?? text.Trim();
        var ssml = $"<speak version='1.0' xml:lang='{locale}'><voice xml:lang='{locale}' name='{voice}'>{escaped}</voice></speak>";

        using var req = new HttpRequestMessage(HttpMethod.Post, $"https://{Region!.Trim()}.tts.speech.microsoft.com/cognitiveservices/v1");
        req.Headers.Add("Ocp-Apim-Subscription-Key", Key!.Trim());
        req.Headers.Add("X-Microsoft-OutputFormat", "audio-24khz-48kbitrate-mono-mp3");
        req.Headers.Add("User-Agent", "LinguaSaaS");
        req.Content = new StringContent(ssml, Encoding.UTF8, "application/ssml+xml");

        using var resp = await http.CreateClient().SendAsync(req, ct);
        if (!resp.IsSuccessStatusCode)
        {
            var err = await resp.Content.ReadAsStringAsync(ct);
            log.LogWarning("Azure TTS hatası ({Status}): {Err}", (int)resp.StatusCode, err);
            return null;
        }
        return await resp.Content.ReadAsByteArrayAsync(ct);
    }
}

/// <summary>Hangfire background job: synthesizes MP3 once, stores via IFileStorageService, and caches AudioUrl.</summary>
public partial class TtsGenerationJob(
    AppDbContext db, ITenantContextSetter tenantSetter, ITtsGeneratorService tts, IFileStorageService storage, ILogger<TtsGenerationJob> log)
{
    public async Task GenerateForVocabularyAsync(Guid? tenantId, Guid vocabularyItemId, CancellationToken ct = default)
    {
        if (!tts.IsConfigured) return;
        if (tenantId is { } tid) tenantSetter.Use(tid);
        else tenantSetter.Use(Guid.Empty, Roles.SuperAdmin);

        var item = await db.VocabularyItems.FirstOrDefaultAsync(v => v.Id == vocabularyItemId, ct);
        if (item is null || !string.IsNullOrWhiteSpace(item.AudioUrl)) return;

        var mp3 = await tts.SynthesizeMp3Async(item.Word, item.Language, ct);
        if (mp3 is null || mp3.Length == 0) return;

        using var ms = new MemoryStream(mp3);
        item.AudioUrl = await storage.SaveAsync(ms, $"{item.Id:N}.mp3", "audio/mpeg", $"tts/vocab/{item.Language}", ct);
        await db.SaveChangesAsync(ct);
        log.LogInformation("Vocabulary TTS cached: {Id} -> {Url}", item.Id, item.AudioUrl);
    }

    public async Task GenerateForLessonPageAsync(Guid tenantId, Guid lessonPageId, CancellationToken ct = default)
    {
        if (!tts.IsConfigured) return;
        tenantSetter.Use(tenantId);

        var page = await db.LessonPages.Include(p => p.Unit).ThenInclude(u => u!.Level)
            .FirstOrDefaultAsync(p => p.Id == lessonPageId, ct);
        if (page is null || !string.IsNullOrWhiteSpace(page.AudioUrl)) return;

        var langId = page.Unit?.Level?.LanguageId;
        var lang = langId is { } id
            ? await db.Languages.Where(l => l.Id == id).Select(l => (TargetLang?)l.Code).FirstOrDefaultAsync(ct) ?? TargetLang.EN
            : TargetLang.EN;

        var raw = $"{page.Title}. {StripMarkdown(page.ContentMarkdown)}";
        if (page.ExampleSentences.Count > 0) raw += " " + string.Join(" ", page.ExampleSentences.Take(5));
        if (raw.Length > 1500) raw = raw[..1500];

        var mp3 = await tts.SynthesizeMp3Async(raw, lang, ct);
        if (mp3 is null || mp3.Length == 0) return;

        using var ms = new MemoryStream(mp3);
        page.AudioUrl = await storage.SaveAsync(ms, $"{page.Id:N}.mp3", "audio/mpeg", $"tts/pages/{lang}", ct);
        await db.SaveChangesAsync(ct);
        log.LogInformation("LessonPage TTS cached: {Id} -> {Url}", page.Id, page.AudioUrl);
    }

    [GeneratedRegex(@"[#*_`>\[\]\(\)]+")]
    private static partial Regex MarkdownChars();

    private static string StripMarkdown(string md) =>
        string.Join(' ', MarkdownChars().Replace(md ?? "", " ").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
}
