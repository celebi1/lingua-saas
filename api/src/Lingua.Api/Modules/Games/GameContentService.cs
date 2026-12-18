using Hangfire;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Infrastructure.Tts;
using Lingua.Api.Modules.Academic;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Games;

public class GameContentService(AppDbContext db, ITenantContext tenant, ClassAccess access, IBackgroundJobClient jobs)
{
    public async Task<VocabularyDto> CreateVocabularyAsync(CreateVocabularyDto d)
    {
        var tenantId = await ResolveOwnerAsync(d.IsGlobal, d.ClassId);
        var level = d.Level.Trim().ToUpperInvariant();
        var word = d.Word.Trim();
        if (await db.VocabularyItems.AnyAsync(x => x.TenantId == tenantId && x.ClassId == d.ClassId &&
                x.Language == d.Language && x.Level == level && x.Word == word))
            throw AppException.Conflict("Bu kelime havuzda zaten var.");

        if (d.WordSetId is { } wsid)
        {
            if (d.IsGlobal) throw AppException.BadRequest("Global havuz öğesi kelime setine atanamaz.");
            if (!await db.WordSets.AnyAsync(w => w.Id == wsid)) throw AppException.NotFound("Kelime seti");
        }

        var e = new VocabularyItem
        {
            TenantId = tenantId, ClassId = d.ClassId, WordSetId = d.WordSetId, Language = d.Language, Level = level, UnitNo = d.UnitNo,
            Word = word, MeaningTr = d.MeaningTr.Trim(), ExampleSentence = d.ExampleSentence.Trim(),
            GrammarTag = d.GrammarTag?.Trim(), AudioUrl = d.AudioUrl, IsRtl = d.Language == TargetLang.AR
        };
        db.VocabularyItems.Add(e);
        await db.SaveChangesAsync();
        if (string.IsNullOrWhiteSpace(e.AudioUrl))
        {
            var tid = e.TenantId; var id = e.Id;
            jobs.Enqueue<TtsGenerationJob>(j => j.GenerateForVocabularyAsync(tid, id, CancellationToken.None));
        }
        return ToDto(e);
    }

    public async Task<VocabularyDto> UpdateVocabularyAsync(Guid id, CreateVocabularyDto d)
    {
        var e = await db.VocabularyItems.FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("Kelime");
        if (e.TenantId is null && !tenant.IsSuperAdmin) throw AppException.Forbidden("Global havuz kelimesini düzenleyemezsiniz.");
        if (e.TenantId is not null && !tenant.IsSuperAdmin && e.TenantId != tenant.TenantId) throw AppException.Forbidden();
        if (d.WordSetId is { } wsid && !await db.WordSets.AnyAsync(w => w.Id == wsid)) throw AppException.NotFound("Kelime seti");

        e.Language = d.Language;
        e.Level = d.Level.Trim().ToUpperInvariant();
        e.UnitNo = d.UnitNo;
        e.Word = d.Word.Trim();
        e.MeaningTr = d.MeaningTr.Trim();
        e.ExampleSentence = d.ExampleSentence.Trim();
        e.GrammarTag = d.GrammarTag?.Trim();
        e.AudioUrl = d.AudioUrl;
        e.WordSetId = e.TenantId is null ? null : d.WordSetId;
        e.IsRtl = d.Language == TargetLang.AR;
        await db.SaveChangesAsync();
        return ToDto(e);
    }

    public async Task DeleteVocabularyAsync(Guid id)
    {
        var e = await db.VocabularyItems.FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("Kelime");
        if (e.TenantId is null && !tenant.IsSuperAdmin) throw AppException.Forbidden("Global havuz kelimesini silemezsiniz.");
        if (e.TenantId is not null && !tenant.IsSuperAdmin && e.TenantId != tenant.TenantId) throw AppException.Forbidden();
        db.VocabularyItems.Remove(e);
        await db.SaveChangesAsync();
    }

    public async Task<List<VocabularyDto>> ListVocabularyAsync(TargetLang? language, string? level, int? unitNo, Guid? classId, string? scope = null, Guid? wordSetId = null)
    {
        var q = db.VocabularyItems.AsQueryable();
        if (language is { } l) q = q.Where(x => x.Language == l);
        if (!string.IsNullOrWhiteSpace(level)) { var lv = level.Trim().ToUpperInvariant(); q = q.Where(x => x.Level == lv); }
        if (unitNo is { } u) q = q.Where(x => x.UnitNo == u);
        if (wordSetId is { } wsid) q = q.Where(x => x.WordSetId == wsid);
        if (string.Equals(scope, "Global", StringComparison.OrdinalIgnoreCase)) q = q.Where(x => x.TenantId == null);
        else if (string.Equals(scope, "Tenant", StringComparison.OrdinalIgnoreCase)) q = q.Where(x => x.TenantId != null);
        q = q.Where(x => x.ClassId == null || x.ClassId == classId);
        return await q.OrderBy(x => x.Language).ThenBy(x => x.UnitNo).ThenBy(x => x.Word).Select(x => ToDto(x)).ToListAsync();
    }

    // ---------- Word Sets ----------
    public async Task<List<WordSetDto>> ListWordSetsAsync(TargetLang? language)
    {
        var q = db.WordSets.AsQueryable();
        if (language is { } l) q = q.Where(w => w.Language == l);
        return await q.OrderByDescending(w => w.CreatedAtUtc)
            .Select(w => new WordSetDto(w.Id, w.Name, w.Description, w.Language, w.Level, w.UnitNo,
                db.VocabularyItems.Count(v => v.WordSetId == w.Id), w.CreatedAtUtc)).ToListAsync();
    }

    public async Task<WordSetDto> CreateWordSetAsync(CreateWordSetDto d)
    {
        var e = new WordSet
        {
            Name = d.Name.Trim(), Description = d.Description?.Trim(), Language = d.Language,
            Level = d.Level.Trim().ToUpperInvariant(), UnitNo = d.UnitNo, CreatedBy = tenant.RequireUserId()
        };
        db.WordSets.Add(e);
        await db.SaveChangesAsync();
        return new(e.Id, e.Name, e.Description, e.Language, e.Level, e.UnitNo, 0, e.CreatedAtUtc);
    }

    public async Task<WordSetDto> UpdateWordSetAsync(Guid id, CreateWordSetDto d)
    {
        var e = await db.WordSets.FirstOrDefaultAsync(w => w.Id == id) ?? throw AppException.NotFound("Kelime seti");
        e.Name = d.Name.Trim(); e.Description = d.Description?.Trim();
        e.Language = d.Language; e.Level = d.Level.Trim().ToUpperInvariant(); e.UnitNo = d.UnitNo;
        await db.SaveChangesAsync();
        var count = await db.VocabularyItems.CountAsync(v => v.WordSetId == id);
        return new(e.Id, e.Name, e.Description, e.Language, e.Level, e.UnitNo, count, e.CreatedAtUtc);
    }

    public async Task DeleteWordSetAsync(Guid id)
    {
        var e = await db.WordSets.FirstOrDefaultAsync(w => w.Id == id) ?? throw AppException.NotFound("Kelime seti");
        db.WordSets.Remove(e);
        await db.SaveChangesAsync();
    }

    public async Task<GrammarDto> CreateGrammarAsync(CreateGrammarDto d)
    {
        var tenantId = await ResolveOwnerAsync(d.IsGlobal, d.ClassId);
        var p = d.Payload;
        var tokens = p.Tokens.Select(t => t.Trim()).Where(t => t.Length > 0).ToList();
        if (tokens.Count < 2) throw AppException.BadRequest("En az 2 token gerekli.");

        var payload = new GrammarPayload { Tokens = tokens, Explanation = p.Explanation, TranslationTr = p.TranslationTr };
        if (d.Kind == GrammarKind.Cloze)
        {
            if (p.BlankIndex is not { } bi || bi < 0 || bi >= tokens.Count) throw AppException.BadRequest("blankIndex geçersiz.");
            var correct = tokens[bi];
            if (!string.IsNullOrWhiteSpace(p.CorrectAnswer) && p.CorrectAnswer.Trim() != correct)
                throw AppException.BadRequest("correctAnswer, blankIndex'teki token ile aynı olmalı.");
            var options = (p.Options ?? []).Select(o => o.Trim()).Where(o => o.Length > 0).Distinct().ToList();
            if (!options.Contains(correct)) options.Add(correct);
            if (options.Count < 2) throw AppException.BadRequest("Cloze için en az 2 seçenek gerekli.");
            payload.BlankIndex = bi; payload.CorrectAnswer = correct; payload.Options = options;
        }
        else
        {
            payload.CorrectAnswer = string.Join(' ', tokens);
            payload.Options = (p.Options ?? []).Select(o => o.Trim()).Where(o => o.Length > 0).Except(tokens).Distinct().ToList();
        }

        var e = new GrammarItem
        {
            TenantId = tenantId, ClassId = d.ClassId, Language = d.Language, Level = d.Level.Trim().ToUpperInvariant(),
            UnitNo = d.UnitNo, Kind = d.Kind, Payload = payload, IsRtl = d.Language == TargetLang.AR
        };
        db.GrammarItems.Add(e);
        await db.SaveChangesAsync();
        return ToDto(e);
    }

    public async Task<List<GrammarDto>> ListGrammarAsync(TargetLang? language, string? level, int? unitNo, GrammarKind? kind, Guid? classId)
    {
        var q = db.GrammarItems.AsQueryable();
        if (language is { } l) q = q.Where(x => x.Language == l);
        if (!string.IsNullOrWhiteSpace(level)) { var lv = level.Trim().ToUpperInvariant(); q = q.Where(x => x.Level == lv); }
        if (unitNo is { } u) q = q.Where(x => x.UnitNo == u);
        if (kind is { } k) q = q.Where(x => x.Kind == k);
        q = q.Where(x => x.ClassId == null || x.ClassId == classId);
        var list = await q.OrderBy(x => x.Language).ThenBy(x => x.UnitNo).ToListAsync();
        return list.Select(ToDto).ToList();
    }

    /// <summary>Global pool: SuperAdmin only. Otherwise the caller's tenant (class-specific if ClassId is given).</summary>
    private async Task<Guid?> ResolveOwnerAsync(bool isGlobal, Guid? classId)
    {
        if (isGlobal)
        {
            if (!tenant.IsSuperAdmin) throw AppException.Forbidden("Global havuza yalnızca SuperAdmin ekleyebilir.");
            if (classId is not null) throw AppException.BadRequest("Global havuz öğesi sınıfa özel olamaz.");
            return null;
        }
        var tenantId = tenant.RequireTenantId();
        if (classId is { } c) await access.RequireManageAsync(c);
        return tenantId;
    }

    private static VocabularyDto ToDto(VocabularyItem x) => new(x.Id, x.TenantId, x.ClassId, x.WordSetId, x.Language, x.Level, x.UnitNo, x.Word,
        x.MeaningTr, x.ExampleSentence, x.GrammarTag, x.IsRtl, x.AudioUrl);
    private static GrammarDto ToDto(GrammarItem x) => new(x.Id, x.TenantId, x.ClassId, x.Language, x.Level, x.UnitNo, x.Kind, x.Payload, x.IsRtl);
}
