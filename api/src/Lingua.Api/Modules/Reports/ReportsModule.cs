using System.ComponentModel.DataAnnotations;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Modules.Academic;
using Lingua.Api.Modules.Attendance;
using Lingua.Api.Modules.Crm;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace Lingua.Api.Modules.Reports;

// ---------- Entity ----------
public class StudentCertificate : TenantEntity
{
    public string VerificationCode { get; set; } = "";
    public Guid StudentId { get; set; }
    public TargetLang Language { get; set; }
    public string CompletedLevel { get; set; } = "";
    public DateTime CompletedAtUtc { get; set; } = DateTime.UtcNow;
    public Guid IssuedBy { get; set; }
    public string? Note { get; set; }
}

// ---------- DTOs ----------
public record CreateCertificateDto(
    [Required] Guid StudentId, TargetLang Language, [Required, MaxLength(40)] string CompletedLevel,
    DateTimeOffset? CompletedAt, [MaxLength(300)] string? Note);

public record CertificateDto(
    Guid Id, string VerificationCode, Guid StudentId, string StudentName,
    TargetLang Language, string CompletedLevel, DateTime CompletedAtUtc, string? Note, DateTime CreatedAtUtc);

public record VerifyCertificateDto(
    bool IsValid, string VerificationCode, string? TenantName, string? TenantLogoUrl, string PrimaryColorHex,
    string? StudentMaskedName, string? StudentFullName, TargetLang? Language, string? CompletedLevel, DateTime? CompletedAtUtc);

// ---------- Service ----------
public class ReportService(AppDbContext db, ITenantContext tenant, IWebHostEnvironment env, IHttpClientFactory http, IConfiguration cfg, ILogger<ReportService> log)
{
    private static readonly object PdfLock = new();
    private static bool _pdfInit;

    private static void EnsurePdf()
    {
        if (_pdfInit) return;
        lock (PdfLock)
        {
            if (_pdfInit) return;
            QuestPDF.Settings.License = LicenseType.Community;
            // Prevents crashes on environments lacking specific Arabic/Cyrillic glyphs.
            QuestPDF.Settings.CheckIfAllTextGlyphsAreAvailable = false;
            _pdfInit = true;
        }
    }

    private async Task RequireCanViewStudentAsync(Guid studentId)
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
    }

    private async Task<QuestPDF.Infrastructure.Image?> LoadLogoAsync(string? logoUrl, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(logoUrl)) return null;
        try
        {
            byte[]? raw = null;
            if (logoUrl.StartsWith("/uploads/"))
            {
                var rel = logoUrl["/uploads/".Length..].Replace('/', Path.DirectorySeparatorChar);
                var root = Path.Combine(env.WebRootPath ?? Path.Combine(env.ContentRootPath, "wwwroot"), "uploads");
                var full = Path.GetFullPath(Path.Combine(root, rel));
                if (full.StartsWith(Path.GetFullPath(root)) && File.Exists(full))
                    raw = await File.ReadAllBytesAsync(full, ct);
            }
            else if (logoUrl.StartsWith("http://") || logoUrl.StartsWith("https://"))
            {
                var client = http.CreateClient();
                client.Timeout = TimeSpan.FromSeconds(5);
                raw = await client.GetByteArrayAsync(logoUrl, ct);
            }
            // Validate decoded image so corrupt/SVG/HTML responses never throw inside QuestPDF layout.
            return raw is { Length: > 0 } ? QuestPDF.Infrastructure.Image.FromBinaryData(raw) : null;
        }
        catch (Exception ex)
        {
            log.LogWarning(ex, "PDF logosu yüklenemedi, logosuz devam ediliyor: {Url}", logoUrl);
            return null;
        }
    }

    private static string SafeHex(string? hex)
        => !string.IsNullOrWhiteSpace(hex) && hex.StartsWith('#') && hex.Length == 7 ? hex : "#4F46E5";

    private static string SanitizeFileName(string raw)
    {
        var map = new Dictionary<char, char> { ['ç'] = 'c', ['Ç'] = 'C', ['ğ'] = 'g', ['Ğ'] = 'G', ['ı'] = 'i', ['İ'] = 'I', ['ö'] = 'o', ['Ö'] = 'O', ['ş'] = 's', ['Ş'] = 'S', ['ü'] = 'u', ['Ü'] = 'U' };
        var chars = raw.Select(c => map.TryGetValue(c, out var r) ? r : (char.IsAsciiLetterOrDigit(c) || c is '-' or '_' ? c : '_')).ToArray();
        var s = new string(chars).Trim('_');
        return string.IsNullOrEmpty(s) ? "ogrenci" : s;
    }

    private static TextStyle BaseText(float size = 10, string? color = null)
        => TextStyle.Default
            .FontFamily("DejaVu Sans")
            .FontSize(size)
            .FontColor(color ?? "#0F172A")
            .Fallback(f => f.FontFamily("Noto Sans")
                .Fallback(f2 => f2.FontFamily("Noto Sans Arabic")
                    .Fallback(f3 => f3.FontFamily("Liberation Sans"))));

    // ---------------- Report Card PDF ----------------
    public async Task<(byte[] Bytes, string FileName)> BuildReportCardPdfAsync(Guid studentId, CancellationToken ct)
    {
        EnsurePdf();
        await RequireCanViewStudentAsync(studentId);

        var student = await db.Users.FirstOrDefaultAsync(u => u.Id == studentId && u.Role == Roles.Student, ct)
            ?? throw AppException.NotFound("Öğrenci");
        if (student.TenantId is not { } tid) throw AppException.BadRequest("Öğrenciye ait kurum bulunamadı.");
        var tInfo = await db.Tenants.FirstOrDefaultAsync(t => t.Id == tid, ct)
            ?? throw AppException.NotFound("Kurum");
        var accent = SafeHex(tInfo.PrimaryColorHex);
        var logo = await LoadLogoAsync(tInfo.LogoUrl, ct);

        var classRows = await (from cs in db.ClassStudents where cs.StudentId == studentId join c in db.Classes on cs.ClassId equals c.Id select new { c.Id, c.Name }).ToListAsync(ct);
        var classNames = classRows.Select(c => c.Name).ToList();
        var classIds = classRows.Select(c => c.Id).ToList();

        // Attendance
        var att = await db.AttendanceRecords.Where(r => r.StudentId == studentId).Select(r => r.Status).ToListAsync(ct);
        var attPresent = att.Count(s => s == AttendanceStatus.Present);
        var attLate = att.Count(s => s == AttendanceStatus.Late);
        var attAbsent = att.Count(s => s == AttendanceStatus.Absent);
        var attPct = att.Count == 0 ? 100m : Math.Round((attPresent + attLate) * 100m / att.Count, 1);

        // Exams & unit breakdown
        var attempts = await db.ExamAttempts.Where(a => a.StudentId == studentId).Select(a => new { a.Id, a.Score, a.MaxScore }).ToListAsync(ct);
        var examAvg = attempts.Count == 0 ? 0m : Math.Round(attempts.Average(a => a.MaxScore <= 0 ? 0m : a.Score * 100m / a.MaxScore), 1);
        var attemptIds = attempts.Select(a => a.Id).ToList();
        var unitStats = new List<(string Title, int Total, int Correct, decimal Pct)>();
        if (attemptIds.Count > 0)
        {
            var rawUnits = await (from ans in db.ExamAnswers
                                  where attemptIds.Contains(ans.AttemptId)
                                  join q in db.ExamQuestions on ans.QuestionId equals q.Id
                                  where q.UnitId != null
                                  join u in db.Units on q.UnitId!.Value equals u.Id
                                  select new { u.Title, ans.IsCorrect }).ToListAsync(ct);
            unitStats = rawUnits.GroupBy(x => x.Title)
                .Select(g => (
                    Title: g.Key ?? "Ünite",
                    Total: g.Count(),
                    Correct: g.Count(x => x.IsCorrect),
                    Pct: g.Count() == 0 ? 0m : Math.Round(g.Count(x => x.IsCorrect) * 100m / g.Count(), 1)))
                .OrderByDescending(x => x.Pct).ToList();
        }

        // Homework
        var hwTotal = classIds.Count == 0 ? 0 : await db.Homeworks.CountAsync(h => classIds.Contains(h.ClassId), ct);
        var hwDone = await db.HomeworkSubmissions.CountAsync(s => s.StudentId == studentId, ct);
        var hwPct = hwTotal == 0 ? 100m : Math.Round(Math.Min(hwDone, hwTotal) * 100m / hwTotal, 1);

        // Games
        var totalXp = await db.GameSessions.Where(s => s.StudentId == studentId && s.CompletedAtUtc != null).SumAsync(s => (int?)s.Xp, ct) ?? 0;
        var masteredWords = await db.SrsStates.CountAsync(s => s.StudentId == studentId && s.Repetitions >= 2, ct);

        var bytes = Document.Create(doc =>
        {
            doc.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(32);
                page.DefaultTextStyle(BaseText(10));

                page.Header().BorderBottom(2).BorderColor(accent).PaddingBottom(10).Row(row =>
                {
                    if (logo is not null)
                        row.ConstantItem(52).Height(52).PaddingRight(12).Image(logo).FitArea();
                    row.RelativeItem().Column(col =>
                    {
                        col.Item().Text(tInfo.Name).FontSize(18).Bold().FontColor(accent);
                        col.Item().Text("Öğrenci Gelişim Karnesi").FontSize(11).FontColor("#475569");
                    });
                    row.ConstantItem(140).AlignRight().Column(col =>
                    {
                        col.Item().Text(DateTime.UtcNow.ToString("dd.MM.yyyy")).FontSize(10).SemiBold();
                        col.Item().Text(student.FullName).FontSize(10).FontColor("#334155");
                        if (classNames.Count > 0) col.Item().Text(string.Join(", ", classNames)).FontSize(8).FontColor("#64748B");
                    });
                });

                page.Content().PaddingVertical(18).Column(col =>
                {
                    col.Spacing(16);

                    // KPI row
                    col.Item().Row(row =>
                    {
                        row.Spacing(10);
                        void Kpi(string label, string val, string sub) =>
                            row.RelativeItem().Border(1).BorderColor("#E2E8F0").Background("#F8FAFC").Padding(12).Column(c =>
                            {
                                c.Item().Text(label).FontSize(8).FontColor("#64748B");
                                c.Item().PaddingTop(4).Text(val).FontSize(18).Bold().FontColor(accent);
                                c.Item().PaddingTop(2).Text(sub).FontSize(8).FontColor("#475569");
                            });
                        Kpi("YOKLAMA", $"%{attPct}", $"Var: {attPresent} · Geç: {attLate} · Yok: {attAbsent}");
                        Kpi("SINAV ORT.", attempts.Count == 0 ? "-" : $"%{examAvg}", $"{attempts.Count} sınav tamamlandı");
                        Kpi("ÖDEV", $"%{hwPct}", $"{hwDone} / {hwTotal} teslim");
                        Kpi("OYUN & KELİME", $"{totalXp} XP", $"{masteredWords} pekiştirilen kelime");
                    });

                    // Unit breakdown
                    col.Item().Text("Ünite Bazlı Başarı Analizi").FontSize(12).Bold();
                    if (unitStats.Count == 0)
                    {
                        col.Item().Text("Henüz üniteye bağlı sınav verisi bulunmuyor.").FontColor("#64748B");
                    }
                    else
                    {
                        col.Item().Table(tbl =>
                        {
                            tbl.ColumnsDefinition(c => { c.RelativeColumn(4); c.RelativeColumn(1.2f); c.RelativeColumn(1.2f); c.RelativeColumn(1.5f); c.RelativeColumn(2); });
                            tbl.Header(h =>
                            {
                                void H(string t) => h.Cell().Background("#F1F5F9").Padding(6).Text(t).FontSize(9).SemiBold();
                                H("Ünite"); H("Doğru"); H("Toplam"); H("Başarı"); H("Durum");
                            });
                            foreach (var u in unitStats)
                            {
                                var tag = u.Pct >= 75 ? ("Güçlü", "#15803D") : u.Pct >= 50 ? ("Orta", "#B45309") : ("Geliştirilmeli", "#B91C1C");
                                tbl.Cell().BorderBottom(1).BorderColor("#E2E8F0").Padding(6).Text(u.Title);
                                tbl.Cell().BorderBottom(1).BorderColor("#E2E8F0").Padding(6).Text(u.Correct.ToString());
                                tbl.Cell().BorderBottom(1).BorderColor("#E2E8F0").Padding(6).Text(u.Total.ToString());
                                tbl.Cell().BorderBottom(1).BorderColor("#E2E8F0").Padding(6).Text($"%{u.Pct}").SemiBold();
                                tbl.Cell().BorderBottom(1).BorderColor("#E2E8F0").Padding(6).Text(tag.Item1).FontColor(tag.Item2).SemiBold();
                            }
                        });
                    }
                });

                page.Footer().AlignCenter().Text($"{tInfo.Name} · Lingua ile otomatik üretilmiştir.").FontSize(8).FontColor("#94A3B8");
            });
        }).GeneratePdf();

        return (bytes, $"karne-{SanitizeFileName(student.FullName)}.pdf");
    }

    // ---------------- Certificates ----------------
    public async Task<List<CertificateDto>> ListCertificatesAsync()
    {
        var me = tenant.RequireUserId();
        var q = db.StudentCertificates.AsQueryable();
        q = tenant.Role switch
        {
            Roles.Director => q,
            Roles.Student => q.Where(c => c.StudentId == me),
            Roles.Parent => q.Where(c => db.ParentStudents.Any(p => p.ParentUserId == me && p.StudentUserId == c.StudentId)),
            Roles.Teacher => q.Where(c => db.ClassStudents.Any(cs => cs.StudentId == c.StudentId && db.Classes.Any(cl => cl.Id == cs.ClassId && cl.TeacherId == me))),
            _ => throw AppException.Forbidden()
        };
        var list = await q.OrderByDescending(c => c.CompletedAtUtc).ToListAsync();
        var sIds = list.Select(c => c.StudentId).Distinct().ToList();
        var names = await db.Users.Where(u => sIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName);
        return list.Select(c => new CertificateDto(c.Id, c.VerificationCode, c.StudentId, names.GetValueOrDefault(c.StudentId, ""),
            c.Language, c.CompletedLevel, c.CompletedAtUtc, c.Note, c.CreatedAtUtc)).ToList();
    }

    public async Task<CertificateDto> CreateCertificateAsync(CreateCertificateDto dto)
    {
        var student = await db.Users.FirstOrDefaultAsync(u => u.Id == dto.StudentId && u.Role == Roles.Student)
            ?? throw AppException.NotFound("Öğrenci");
        var code = $"LNG-{Guid.NewGuid().ToString("N")[..10].ToUpperInvariant()}";
        var e = new StudentCertificate
        {
            VerificationCode = code, StudentId = student.Id, Language = dto.Language,
            CompletedLevel = dto.CompletedLevel.Trim().ToUpperInvariant(),
            CompletedAtUtc = dto.CompletedAt is { } x ? Utc.From(x) : Utc.Now,
            IssuedBy = tenant.RequireUserId(), Note = dto.Note?.Trim()
        };
        db.StudentCertificates.Add(e);
        await db.SaveChangesAsync();
        return new(e.Id, e.VerificationCode, e.StudentId, student.FullName, e.Language, e.CompletedLevel, e.CompletedAtUtc, e.Note, e.CreatedAtUtc);
    }

    public async Task<(byte[] Bytes, string FileName)> BuildCertificatePdfAsync(Guid certificateId, CancellationToken ct)
    {
        EnsurePdf();
        var cert = await db.StudentCertificates.FirstOrDefaultAsync(c => c.Id == certificateId, ct) ?? throw AppException.NotFound("Sertifika");
        await RequireCanViewStudentAsync(cert.StudentId);

        var student = await db.Users.FirstAsync(u => u.Id == cert.StudentId, ct);
        var tInfo = await db.Tenants.FirstAsync(t => t.Id == cert.TenantId, ct);
        var accent = SafeHex(tInfo.PrimaryColorHex);
        var logo = await LoadLogoAsync(tInfo.LogoUrl, ct);
        var baseUrl = (cfg["Frontend:BaseUrl"] ?? "http://localhost:5173").TrimEnd('/');
        var qrBytes = CrmService.RenderQrPng($"{baseUrl}/verify/{cert.VerificationCode}", 8);

        var bytes = Document.Create(doc =>
        {
            doc.Page(page =>
            {
                page.Size(PageSizes.A4.Landscape());
                page.Margin(28);
                page.DefaultTextStyle(BaseText(12));

                page.Content().Border(4).BorderColor(accent).Padding(24).Border(1).BorderColor("#CBD5E1").Padding(28).Column(col =>
                {
                    col.Item().AlignCenter().Row(r =>
                    {
                        if (logo is not null) r.ConstantItem(60).Height(60).PaddingRight(12).Image(logo).FitArea();
                        r.AutoItem().AlignMiddle().Text(tInfo.Name).FontSize(22).Bold().FontColor(accent);
                    });

                    col.Item().PaddingTop(24).AlignCenter().Text("BAŞARI SERTİFİKASI").FontSize(30).Bold().FontColor("#0F172A").LetterSpacing(0.08f);
                    col.Item().PaddingTop(14).AlignCenter().Text("Bu belge,").FontSize(13).FontColor("#475569");
                    col.Item().PaddingTop(10).AlignCenter().Text(student.FullName).FontSize(28).Bold().FontColor(accent);
                    col.Item().PaddingTop(12).AlignCenter().Text(
                        $"adlı öğrencinin {cert.Language} — {cert.CompletedLevel} kurunu başarıyla tamamladığını gösterir.").FontSize(14).FontColor("#1E293B");
                    if (!string.IsNullOrWhiteSpace(cert.Note))
                        col.Item().PaddingTop(8).AlignCenter().Text(cert.Note).FontSize(11).Italic().FontColor("#64748B");

                    col.Item().ExtendVertical();

                    col.Item().Row(r =>
                    {
                        r.RelativeItem().AlignBottom().Column(c =>
                        {
                            c.Item().Text($"Tarih: {cert.CompletedAtUtc:dd.MM.yyyy}").FontSize(11);
                            c.Item().Text($"Doğrulama Kodu: {cert.VerificationCode}").FontSize(10).FontColor("#475569");
                        });
                        r.ConstantItem(96).Column(c =>
                        {
                            c.Item().AlignCenter().Width(84).Height(84).Image(qrBytes).FitArea();
                            c.Item().AlignCenter().Text("QR ile Doğrula").FontSize(8).FontColor("#64748B");
                        });
                    });
                });
            });
        }).GeneratePdf();

        return (bytes, $"sertifika-{cert.VerificationCode}.pdf");
    }

    public async Task<VerifyCertificateDto> VerifyAsync(string code)
    {
        var c = code.Trim().ToUpperInvariant();
        var cert = await db.StudentCertificates.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.VerificationCode == c);
        if (cert is null) return new(false, c, null, null, "#4F46E5", null, null, null, null, null);

        var tInfo = await db.Tenants.FirstAsync(t => t.Id == cert.TenantId);
        var student = await db.Users.IgnoreQueryFilters().FirstAsync(u => u.Id == cert.StudentId);
        var masked = string.Join(' ', student.FullName.Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Select(p => p.Length <= 2 ? p[0] + "*" : p[..2] + new string('*', Math.Min(5, p.Length - 2))));

        return new(true, cert.VerificationCode, tInfo.Name, tInfo.LogoUrl, SafeHex(tInfo.PrimaryColorHex),
            masked, student.FullName, cert.Language, cert.CompletedLevel, cert.CompletedAtUtc);
    }

    // ---------------- Weekly Schedule PDF ----------------
    public async Task<(byte[] Bytes, string FileName)> BuildSchedulePdfAsync(Guid? classId, Guid? teacherId, Guid? roomId, CancellationToken ct)
    {
        EnsurePdf();
        var tid = tenant.RequireTenantId();
        var me = tenant.RequireUserId();
        var tInfo = await db.Tenants.FirstAsync(t => t.Id == tid, ct);
        var accent = SafeHex(tInfo.PrimaryColorHex);
        var logo = await LoadLogoAsync(tInfo.LogoUrl, ct);

        var q = db.ScheduleSlots.AsQueryable();
        switch (tenant.Role)
        {
            case Roles.Director: break;
            case Roles.Teacher: q = q.Where(s => s.TeacherId == me); break;
            case Roles.Student: q = q.Where(s => db.ClassStudents.Any(cs => cs.ClassId == s.ClassId && cs.StudentId == me)); break;
            case Roles.Parent:
                q = q.Where(s => db.ClassStudents.Any(cs => cs.ClassId == s.ClassId &&
                    db.ParentStudents.Any(p => p.ParentUserId == me && p.StudentUserId == cs.StudentId)));
                break;
            default: throw AppException.Forbidden();
        }
        var filterParts = new List<string>();
        if (classId is { } cid)
        {
            q = q.Where(s => s.ClassId == cid);
            var n = await db.Classes.Where(c => c.Id == cid).Select(c => c.Name).FirstOrDefaultAsync(ct);
            if (n is not null) filterParts.Add($"Sınıf: {n}");
        }
        if (teacherId is { } teacherGuid && tenant.IsInRole(Roles.Director))
        {
            q = q.Where(s => s.TeacherId == teacherGuid);
            var n = await db.Users.Where(u => u.Id == teacherGuid).Select(u => u.FullName).FirstOrDefaultAsync(ct);
            if (n is not null) filterParts.Add($"Öğretmen: {n}");
        }
        if (roomId is { } rid)
        {
            q = q.Where(s => s.RoomId == rid);
            var n = await db.ClassroomRooms.Where(r => r.Id == rid).Select(r => r.Name).FirstOrDefaultAsync(ct);
            if (n is not null) filterParts.Add($"Derslik: {n}");
        }

        var slots = await (from s in q
                           join c in db.Classes on s.ClassId equals c.Id
                           join u in db.Users on s.TeacherId equals u.Id
                           join r in db.ClassroomRooms on s.RoomId equals r.Id
                           orderby s.StartTime
                           select new { s.DayOfWeek, s.StartTime, s.EndTime, ClassName = c.Name, TeacherName = u.FullName, RoomName = r.Name }).ToListAsync(ct);

        DayOfWeek[] days = [DayOfWeek.Monday, DayOfWeek.Tuesday, DayOfWeek.Wednesday, DayOfWeek.Thursday, DayOfWeek.Friday, DayOfWeek.Saturday, DayOfWeek.Sunday];
        string[] dayLabels = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
        var minHour = slots.Count == 0 ? 8 : Math.Min(8, slots.Min(s => s.StartTime.Hour));
        var maxHour = slots.Count == 0 ? 20 : Math.Max(20, slots.Max(s => s.EndTime.Hour));
        var hours = Enumerable.Range(minHour, Math.Max(1, maxHour - minHour + 1)).ToList();
        var filterText = filterParts.Count == 0 ? "Tüm Haftalık Program" : string.Join(" · ", filterParts);

        var bytes = Document.Create(doc =>
        {
            doc.Page(page =>
            {
                page.Size(PageSizes.A4.Landscape());
                page.Margin(22);
                page.DefaultTextStyle(BaseText(8));

                page.Header().BorderBottom(2).BorderColor(accent).PaddingBottom(8).Row(r =>
                {
                    if (logo is not null) r.ConstantItem(38).Height(38).PaddingRight(10).Image(logo).FitArea();
                    r.RelativeItem().Column(c =>
                    {
                        c.Item().Text($"{tInfo.Name} — Haftalık Ders Programı").FontSize(14).Bold().FontColor(accent);
                        c.Item().Text(filterText).FontSize(9).FontColor("#475569");
                    });
                    r.ConstantItem(110).AlignRight().AlignMiddle().Text(DateTime.UtcNow.ToString("dd.MM.yyyy")).FontSize(9).FontColor("#64748B");
                });

                page.Content().PaddingTop(10).Table(tbl =>
                {
                    tbl.ColumnsDefinition(c =>
                    {
                        c.ConstantColumn(44);
                        for (var i = 0; i < 7; i++) c.RelativeColumn();
                    });
                    tbl.Header(h =>
                    {
                        h.Cell().Background("#F1F5F9").Border(0.5f).BorderColor("#CBD5E1").Padding(4).AlignCenter().Text("Saat").Bold();
                        foreach (var lbl in dayLabels)
                            h.Cell().Background("#F1F5F9").Border(0.5f).BorderColor("#CBD5E1").Padding(4).AlignCenter().Text(lbl).Bold();
                    });

                    foreach (var hr in hours)
                    {
                        tbl.Cell().Background("#F8FAFC").Border(0.5f).BorderColor("#E2E8F0").Padding(3).AlignCenter().Text($"{hr:00}:00").SemiBold().FontColor("#475569");
                        foreach (var d in days)
                        {
                            var matches = slots.Where(s => s.DayOfWeek == d && s.StartTime.Hour == hr).ToList();
                            tbl.Cell().Border(0.5f).BorderColor("#E2E8F0").Padding(2).Column(col =>
                            {
                                col.Spacing(2);
                                foreach (var m in matches)
                                {
                                    col.Item().Background("#EEF2FF").BorderLeft(2).BorderColor(accent).Padding(2.5f).Column(card =>
                                    {
                                        card.Item().Text($"{m.StartTime:HH:mm}-{m.EndTime:HH:mm} {m.ClassName}").FontSize(7.5f).Bold().FontColor("#0F172A");
                                        card.Item().Text($"{m.TeacherName} · {m.RoomName}").FontSize(6.5f).FontColor("#475569");
                                    });
                                }
                            });
                        }
                    }
                });

                page.Footer().AlignCenter().Text($"{tInfo.Name} · Lingua").FontSize(7.5f).FontColor("#94A3B8");
            });
        }).GeneratePdf();

        return (bytes, $"ders-programi-{SanitizeFileName(tInfo.Name)}.pdf");
    }
}

// ---------- Controllers ----------
[ApiController, Authorize, Route("api/v1/reports")]
public class ReportsController(ReportService svc) : ControllerBase
{
    [HttpGet("students/{studentId:guid}/report-card.pdf")]
    public async Task<IActionResult> ReportCard(Guid studentId, CancellationToken ct)
    {
        var (bytes, name) = await svc.BuildReportCardPdfAsync(studentId, ct);
        return File(bytes, "application/pdf", name);
    }

    [HttpGet("certificates")] public async Task<IActionResult> Certificates() => Ok(await svc.ListCertificatesAsync());

    [HttpPost("certificates"), Authorize(Roles = Roles.Director)]
    public async Task<IActionResult> CreateCertificate(CreateCertificateDto dto) => Ok(await svc.CreateCertificateAsync(dto));

    [HttpGet("certificates/{id:guid}/download.pdf")]
    public async Task<IActionResult> DownloadCertificate(Guid id, CancellationToken ct)
    {
        var (bytes, name) = await svc.BuildCertificatePdfAsync(id, ct);
        return File(bytes, "application/pdf", name);
    }

    [HttpGet("/api/v1/schedule/export.pdf")]
    public async Task<IActionResult> ExportSchedule([FromQuery] Guid? classId, [FromQuery] Guid? teacherId, [FromQuery] Guid? roomId, CancellationToken ct)
    {
        var (bytes, name) = await svc.BuildSchedulePdfAsync(classId, teacherId, roomId, ct);
        return File(bytes, "application/pdf", name);
    }
}

[ApiController, AllowAnonymous, Route("api/v1/public/certificates")]
public class PublicCertificatesController(ReportService svc) : ControllerBase
{
    [HttpGet("verify/{code}")] public async Task<IActionResult> Verify(string code) => Ok(await svc.VerifyAsync(code));
}
