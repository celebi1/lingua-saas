using System.Text.RegularExpressions;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Infrastructure.Notifications;
using Lingua.Api.Modules.Academic;
using Lingua.Api.Modules.Communication;
using Lingua.Api.Modules.Exams.Storage;
using Lingua.Api.Modules.Games;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Exams;

public class ExamService(AppDbContext db, ITenantContext tenant, ClassAccess access, IFileStorageService storage, INotificationDispatcher dispatcher)
{
    private static readonly string[] Keys = ["A", "B", "C", "D", "E"];

    public async Task<ExamDto> GenerateFromVocabAsync(GenerateExamFromVocabDto dto)
    {
        var cls = await access.RequireManageAsync(dto.ClassId);
        var level = dto.Level.Trim().ToUpperInvariant();
        var allLangPool = await db.VocabularyItems
            .Where(v => v.Language == dto.Language && (v.ClassId == null || v.ClassId == dto.ClassId))
            .ToListAsync();

        var src = (dto.SourceType ?? "Mixed").Trim();
        List<VocabularyItem> pool;
        if (src.Equals("Global", StringComparison.OrdinalIgnoreCase))
            pool = allLangPool.Where(v => v.TenantId == null && v.Level == level).ToList();
        else if (src.Equals("TenantSet", StringComparison.OrdinalIgnoreCase))
            pool = dto.WordSetId is { } wsid
                ? allLangPool.Where(v => v.TenantId != null && v.WordSetId == wsid).ToList()
                : allLangPool.Where(v => v.TenantId != null && v.Level == level).ToList();
        else
            pool = dto.WordSetId is { } wsid
                ? allLangPool.Where(v => (v.TenantId == null && v.Level == level) || v.WordSetId == wsid).ToList()
                : allLangPool.Where(v => v.Level == level).ToList();

        if (dto.UnitNo is { } u && !(src.Equals("TenantSet", StringComparison.OrdinalIgnoreCase) && dto.WordSetId is not null))
        {
            var filtered = pool.Where(v => v.UnitNo == u).ToList();
            if (filtered.Count > 0) pool = filtered;
        }
        if (pool.Count == 0 || allLangPool.Count < 2)
            throw AppException.BadRequest("Sınav üretmek için seçilen kaynakta yeterli kelime yok.");

        var optCount = Math.Clamp(dto.OptionCount, 2, 5);
        var picked = pool.OrderBy(_ => Random.Shared.Next()).Take(dto.QuestionCount).ToList();
        var start = Utc.From(dto.StartsAt);
        var end = Utc.From(dto.EndsAt);
        if (start is not null && end is not null && end <= start)
            throw AppException.BadRequest("Bitiş, başlangıçtan sonra olmalı.");

        var exam = new Exam
        {
            ClassId = cls.Id,
            Title = string.IsNullOrWhiteSpace(dto.Title) ? $"{dto.Language} {level} Kelime Sınavı" : dto.Title.Trim(),
            StartsAtUtc = start, EndsAtUtc = end, IsPublished = dto.Publish, CreatedBy = tenant.RequireUserId()
        };

        var order = 0;
        foreach (var v in picked)
        {
            string prompt; string correct; List<string> distractors;
            if (dto.QuestionType == VocabQuestionType.TrToTarget)
            {
                prompt = $"\"{v.MeaningTr}\" kelimesinin {dto.Language} karşılığı nedir?";
                correct = v.Word;
                distractors = allLangPool.Where(p => p.Id != v.Id && p.Word != v.Word).Select(p => p.Word).Distinct().OrderBy(_ => Random.Shared.Next()).Take(optCount - 1).ToList();
            }
            else if (dto.QuestionType == VocabQuestionType.Cloze && !string.IsNullOrWhiteSpace(v.ExampleSentence)
                     && Regex.IsMatch(v.ExampleSentence, Regex.Escape(v.Word), RegexOptions.IgnoreCase))
            {
                prompt = Regex.Replace(v.ExampleSentence, Regex.Escape(v.Word), "___", RegexOptions.IgnoreCase);
                correct = v.Word;
                distractors = allLangPool.Where(p => p.Id != v.Id && p.Word != v.Word).Select(p => p.Word).Distinct().OrderBy(_ => Random.Shared.Next()).Take(optCount - 1).ToList();
            }
            else
            {
                prompt = string.IsNullOrWhiteSpace(v.GrammarTag) ? $"\"{v.Word}\" kelimesinin Türkçe anlamı nedir?" : $"\"{v.Word}\" ({v.GrammarTag}) kelimesinin Türkçe anlamı nedir?";
                correct = v.MeaningTr;
                distractors = allLangPool.Where(p => p.Id != v.Id && p.MeaningTr != v.MeaningTr).Select(p => p.MeaningTr).Distinct().OrderBy(_ => Random.Shared.Next()).Take(optCount - 1).ToList();
            }

            var opts = distractors.Append(correct).OrderBy(_ => Random.Shared.Next()).ToList();
            if (opts.Count < 2) continue;
            var ci = opts.IndexOf(correct);
            var q = new ExamQuestion
            {
                OrderNo = ++order, Mode = QuestionMode.Text, Text = prompt, OptionCount = opts.Count,
                CorrectOptionKey = Keys[ci], Points = dto.PointsPerQuestion, TopicTag = $"Ünite {v.UnitNo}"
            };
            for (var i = 0; i < opts.Count; i++) q.Options.Add(new ExamOption { OptionKey = Keys[i], Text = opts[i] });
            exam.Questions.Add(q);
        }

        if (exam.Questions.Count == 0)
            throw AppException.BadRequest("Seçilen kelimelerden yeterli soru oluşturulamadı.");

        db.Exams.Add(exam);
        await db.SaveChangesAsync();
        return ToDto(exam, true);
    }

    public async Task<ExamDto> CreateExamAsync(Guid classId, CreateExamDto dto)
    {
        await access.RequireManageAsync(classId);
        var start = Utc.From(dto.StartsAt);
        var end = Utc.From(dto.EndsAt);
        if (start is not null && end is not null && end <= start) throw AppException.BadRequest("Bitiş, başlangıçtan sonra olmalı.");
        var e = new Exam { ClassId = classId, Title = dto.Title, StartsAtUtc = start, EndsAtUtc = end, CreatedBy = tenant.RequireUserId() };
        db.Exams.Add(e);
        await db.SaveChangesAsync();
        return ToDto(e, true);
    }

    public async Task<QuestionDto> AddQuestionAsync(Guid examId, CreateQuestionForm f, CancellationToken ct)
    {
        var exam = await db.Exams.FirstOrDefaultAsync(x => x.Id == examId, ct) ?? throw AppException.NotFound("Sınav");
        await access.RequireManageAsync(exam.ClassId);
        if (exam.IsPublished) throw AppException.Conflict("Yayınlanmış sınava soru eklenemez.");

        var key = f.CorrectOptionKey.Trim().ToUpperInvariant();
        var q = new ExamQuestion
        {
            ExamId = examId, Mode = f.Mode, Text = f.Text?.Trim(), Points = f.Points,
            UnitId = f.UnitId, TopicTag = f.TopicTag?.Trim(), CorrectOptionKey = key
        };

        if (f.UnitId is { } uid && !await db.Units.AnyAsync(u => u.Id == uid, ct)) throw AppException.NotFound("Ünite");

        if (f.Mode == QuestionMode.Text)
        {
            if (string.IsNullOrWhiteSpace(q.Text)) throw AppException.BadRequest("Metin sorusunda soru metni zorunludur.");
            var texts = (f.OptionTexts ?? []).Select(t => t?.Trim() ?? "").ToList();
            if (texts.Count is < 2 or > 5 || texts.Any(string.IsNullOrEmpty))
                throw AppException.BadRequest("Metin sorusu 2 ile 5 arasında dolu şık içermelidir.");
            q.OptionCount = texts.Count;
            for (var i = 0; i < texts.Count; i++) q.Options.Add(new ExamOption { OptionKey = Keys[i], Text = texts[i] });
        }
        else
        {
            if (f.Image is null || f.Image.Length == 0) throw AppException.BadRequest("Fotoğraflı soruda soru fotoğrafı zorunludur.");
            if (f.OptionCount is not (>= 2 and <= 5)) throw AppException.BadRequest("OptionCount 2, 3, 4 veya 5 olmalıdır.");
            q.OptionCount = f.OptionCount.Value;
            for (var i = 0; i < q.OptionCount; i++) q.Options.Add(new ExamOption { OptionKey = Keys[i] });
        }

        if (!Keys.Take(q.OptionCount).Contains(key))
            throw AppException.BadRequest($"Doğru şık {Keys[0]}-{Keys[q.OptionCount - 1]} aralığında olmalıdır.");

        if (f.Mode == QuestionMode.Photo)
        {
            await using var s = f.Image!.OpenReadStream();
            q.ImageUrl = await storage.SaveAsync(s, f.Image.FileName, f.Image.ContentType, "exam-questions", ct);
        }

        q.OrderNo = (await db.ExamQuestions.Where(x => x.ExamId == examId).MaxAsync(x => (int?)x.OrderNo, ct) ?? 0) + 1;
        db.ExamQuestions.Add(q);
        try { await db.SaveChangesAsync(ct); }
        catch
        {
            if (q.ImageUrl is not null) await storage.DeleteAsync(q.ImageUrl, CancellationToken.None);
            throw;
        }
        return ToQ(q, true);
    }

    public async Task PublishAsync(Guid examId)
    {
        var exam = await db.Exams.Include(x => x.Questions).FirstOrDefaultAsync(x => x.Id == examId) ?? throw AppException.NotFound("Sınav");
        await access.RequireManageAsync(exam.ClassId);
        if (exam.Questions.Count == 0) throw AppException.BadRequest("Soru içermeyen sınav yayınlanamaz.");
        exam.IsPublished = true;
        await db.SaveChangesAsync();
    }

    public async Task<List<ExamSummaryDto>> ListAsync(Guid classId)
    {
        var isStudent = tenant.IsInRole(Roles.Student);
        if (isStudent) await access.RequireStudentInClassAsync(classId, tenant.RequireUserId());
        else await access.RequireManageAsync(classId);

        var q = db.Exams.Where(x => x.ClassId == classId);
        if (isStudent) q = q.Where(x => x.IsPublished);
        return await q.OrderByDescending(x => x.CreatedAtUtc)
            .Select(x => new ExamSummaryDto(x.Id, x.Title, x.StartsAtUtc, x.EndsAtUtc, x.IsPublished, x.Questions.Count)).ToListAsync();
    }

    /// <summary>Teachers see correct answers; students never do.</summary>
    public async Task<ExamDto> GetAsync(Guid examId)
    {
        var exam = await db.Exams.Include(x => x.Questions.OrderBy(q => q.OrderNo)).ThenInclude(q => q.Options)
            .FirstOrDefaultAsync(x => x.Id == examId) ?? throw AppException.NotFound("Sınav");
        if (tenant.IsInRole(Roles.Student))
        {
            await access.RequireStudentInClassAsync(exam.ClassId, tenant.RequireUserId());
            if (!exam.IsPublished) throw AppException.NotFound("Sınav");
            return ToDto(exam, false);
        }
        await access.RequireManageAsync(exam.ClassId);
        return ToDto(exam, true);
    }

    /// <summary>Auto-scores the attempt and returns the unit-based analytics.</summary>
    public async Task<ExamAnalyticsDto> SubmitAsync(Guid examId, SubmitExamDto dto)
    {
        var me = tenant.RequireUserId();
        var exam = await db.Exams.Include(x => x.Questions).FirstOrDefaultAsync(x => x.Id == examId) ?? throw AppException.NotFound("Sınav");
        await access.RequireStudentInClassAsync(exam.ClassId, me);
        if (!exam.IsPublished) throw AppException.NotFound("Sınav");

        var now = Utc.Now;
        if (exam.StartsAtUtc > now) throw AppException.Conflict("Sınav henüz başlamadı.");
        if (exam.EndsAtUtc < now) throw AppException.Conflict("Sınav süresi doldu.");
        if (await db.ExamAttempts.AnyAsync(a => a.ExamId == examId && a.StudentId == me))
            throw AppException.Conflict("Bu sınav daha önce teslim edildi.");

        var given = dto.Answers.GroupBy(a => a.QuestionId).ToDictionary(g => g.Key, g => g.Last().SelectedOptionKey?.Trim().ToUpperInvariant());
        if (given.Keys.Any(id => exam.Questions.All(q => q.Id != id))) throw AppException.BadRequest("Bu sınava ait olmayan soru cevabı var.");

        var attempt = new ExamAttempt { ExamId = examId, StudentId = me, SubmittedAtUtc = now, MaxScore = exam.Questions.Sum(q => q.Points) };
        foreach (var q in exam.Questions)
        {
            var sel = given.GetValueOrDefault(q.Id);
            if (string.IsNullOrEmpty(sel)) sel = null;
            else if (!Keys.Take(q.OptionCount).Contains(sel)) throw AppException.BadRequest($"Geçersiz şık: {sel}");
            var ok = sel == q.CorrectOptionKey;
            if (ok) attempt.Score += q.Points;
            attempt.Answers.Add(new ExamAnswer { QuestionId = q.Id, SelectedOptionKey = sel, IsCorrect = ok });
        }
        db.ExamAttempts.Add(attempt);
        await db.SaveChangesAsync();

        var analytics = await BuildAnalyticsAsync(exam, attempt);

        // Notify linked parents of exam result (SMS is gated by TenantNotificationSettings.AutoSmsOnExamResult & SmsOptIn).
        var parentIds = await db.ParentStudents.Where(p => p.StudentUserId == me).Select(p => p.ParentUserId).ToListAsync();
        if (parentIds.Count > 0)
        {
            var sName = await db.Users.Where(u => u.Id == me).Select(u => u.FullName).FirstOrDefaultAsync() ?? "Öğrenci";
            var clsName = await db.Classes.Where(c => c.Id == exam.ClassId).Select(c => c.Name).FirstOrDefaultAsync() ?? "";
            var notifCfg = await db.TenantNotificationSettings.FirstOrDefaultAsync();
            var tpl = notifCfg?.TemplateExam ?? "Sayın veli, {OgrenciAdi} {Sinif} sınavını tamamladı. Başarı: %{Puan}.";
            var body = tpl.Replace("{OgrenciAdi}", sName).Replace("{Sinif}", string.IsNullOrEmpty(clsName) ? exam.Title : clsName)
                .Replace("{Tarih}", now.ToString("dd.MM.yyyy")).Replace("{Puan}", analytics.Percent.ToString("0.#"));
            var title = $"Sınav sonucu: {exam.Title}";
            var tid = tenant.RequireTenantId();
            var notifs = parentIds.Select(pid => new AppNotification { UserId = pid, Type = "ExamResult", Title = title, Body = body, RelatedId = exam.Id }).ToList();
            db.AppNotifications.AddRange(notifs);
            await db.SaveChangesAsync();
            foreach (var n in notifs)
                await dispatcher.DispatchAsync(new NotificationDispatchRequest(tid, n.UserId, n.Id, "ExamResult", title, body, new() { ["route"] = "exams" }, SendSms: true, SendEmail: true, SendPush: true));
        }

        return analytics;
    }

    /// <summary>Student (self), parent (own child), class teacher or director.</summary>
    public async Task<List<StudentExamSummaryDto>> ListForStudentAsync(Guid studentId)
    {
        var me = tenant.RequireUserId();
        var ok = tenant.Role switch
        {
            Roles.Director or Roles.SuperAdmin => true,
            Roles.Student => me == studentId,
            Roles.Parent => await db.ParentStudents.AnyAsync(p => p.ParentUserId == me && p.StudentUserId == studentId),
            Roles.Teacher => await db.ClassStudents.AnyAsync(cs => cs.StudentId == studentId && db.Classes.Any(c => c.Id == cs.ClassId && c.TeacherId == me)),
            _ => false
        };
        if (!ok) throw AppException.Forbidden();

        var classIds = await db.ClassStudents.Where(cs => cs.StudentId == studentId).Select(cs => cs.ClassId).ToListAsync();
        var classes = await db.Classes.Where(c => classIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, c => c.Name);
        var exams = await db.Exams.Where(e => classIds.Contains(e.ClassId) && e.IsPublished).OrderByDescending(e => e.CreatedAtUtc).ToListAsync();
        var examIds = exams.Select(e => e.Id).ToList();
        var attempts = await db.ExamAttempts.Where(a => a.StudentId == studentId && examIds.Contains(a.ExamId)).ToDictionaryAsync(a => a.ExamId);

        return exams.Select(e =>
        {
            attempts.TryGetValue(e.Id, out var a);
            var pct = a is not null && a.MaxScore > 0 ? Math.Round(a.Score * 100m / a.MaxScore, 1) : (decimal?)null;
            return new StudentExamSummaryDto(e.Id, e.ClassId, classes.GetValueOrDefault(e.ClassId, ""), e.Title, e.StartsAtUtc, e.EndsAtUtc,
                a is not null, a?.SubmittedAtUtc, a?.Score, a?.MaxScore, pct);
        }).ToList();
    }

    public async Task<List<ClassExamReportDto>> ReportAsync()
    {
        var classes = await db.Classes.OrderBy(c => c.Name).Select(c => new { c.Id, c.Name }).ToListAsync();
        var exams = await db.Exams.Select(e => new { e.Id, e.ClassId, e.IsPublished }).ToListAsync();
        var attempts = await db.ExamAttempts.Select(a => new { a.ExamId, a.Score, a.MaxScore }).ToListAsync();
        return classes.Select(c =>
        {
            var ce = exams.Where(e => e.ClassId == c.Id).ToList();
            var ceIds = ce.Select(e => e.Id).ToHashSet();
            var ca = attempts.Where(a => ceIds.Contains(a.ExamId)).ToList();
            var avg = ca.Count == 0 ? 0m : Math.Round(ca.Average(a => a.MaxScore == 0 ? 0m : a.Score * 100m / a.MaxScore), 1);
            return new ClassExamReportDto(c.Id, c.Name, ce.Count, ce.Count(e => e.IsPublished), ca.Count, avg);
        }).ToList();
    }

    /// <summary>Student (self), parent (own child), class teacher or director.</summary>
    public async Task<ExamAnalyticsDto> GetAnalyticsAsync(Guid examId, Guid studentId)
    {
        var exam = await db.Exams.Include(x => x.Questions).FirstOrDefaultAsync(x => x.Id == examId) ?? throw AppException.NotFound("Sınav");
        await access.RequireCanViewStudentAsync(studentId, exam.ClassId);
        var attempt = await db.ExamAttempts.Include(a => a.Answers)
            .FirstOrDefaultAsync(a => a.ExamId == examId && a.StudentId == studentId) ?? throw AppException.NotFound("Sınav sonucu");
        return await BuildAnalyticsAsync(exam, attempt);
    }

    private async Task<ExamAnalyticsDto> BuildAnalyticsAsync(Exam exam, ExamAttempt attempt)
    {
        var answers = attempt.Answers.ToDictionary(a => a.QuestionId);
        var unitIds = exam.Questions.Where(q => q.UnitId != null).Select(q => q.UnitId!.Value).Distinct().ToList();
        var titles = await db.Units.Where(u => unitIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.Title);

        var rows = exam.Questions.OrderBy(q => q.OrderNo).Select(q =>
        {
            answers.TryGetValue(q.Id, out var a);
            return (Q: q, Sel: a?.SelectedOptionKey, Ok: a?.IsCorrect ?? false);
        }).ToList();

        static decimal Pct(int ok, int total) => total == 0 ? 0 : Math.Round(ok * 100m / total, 1);

        var units = rows.GroupBy(r => r.Q.UnitId).Select(g =>
        {
            var c = g.Count(x => x.Ok); var u = g.Count(x => x.Sel is null); var t = g.Count();
            return new UnitAnalyticsDto(g.Key, g.Key is { } id && titles.TryGetValue(id, out var title) ? title : "Genel", t, c, t - c - u, u, Pct(c, t));
        }).OrderBy(x => x.UnitTitle).ToList();

        var topics = rows.Where(r => !string.IsNullOrWhiteSpace(r.Q.TopicTag)).GroupBy(r => r.Q.TopicTag!).Select(g =>
        {
            var c = g.Count(x => x.Ok); var u = g.Count(x => x.Sel is null); var t = g.Count();
            return new TopicAnalyticsDto(g.Key, t, c, t - c - u, u, Pct(c, t));
        }).OrderBy(x => x.Topic).ToList();

        var correct = rows.Count(r => r.Ok);
        var unanswered = rows.Count(r => r.Sel is null);
        var results = rows.Select(r => new QuestionResultDto(r.Q.Id, r.Q.OrderNo, r.Q.UnitId, r.Sel, r.Q.CorrectOptionKey, r.Ok)).ToList();

        return new(exam.Id, exam.Title, attempt.StudentId, attempt.SubmittedAtUtc, attempt.Score, attempt.MaxScore,
            attempt.MaxScore == 0 ? 0 : Math.Round(attempt.Score * 100m / attempt.MaxScore, 1),
            rows.Count, correct, rows.Count - correct - unanswered, unanswered, units, topics, results);
    }

    private static ExamDto ToDto(Exam e, bool showAnswers) => new(e.Id, e.ClassId, e.Title, e.StartsAtUtc, e.EndsAtUtc, e.IsPublished,
        e.Questions.OrderBy(q => q.OrderNo).Select(q => ToQ(q, showAnswers)).ToList());

    private static QuestionDto ToQ(ExamQuestion q, bool showAnswer) => new(q.Id, q.OrderNo, q.Mode, q.Text, q.ImageUrl, q.OptionCount,
        q.Options.OrderBy(o => o.OptionKey).Select(o => new OptionDto(o.OptionKey, o.Text)).ToList(),
        q.UnitId, q.TopicTag, q.Points, showAnswer ? q.CorrectOptionKey : null);
}
