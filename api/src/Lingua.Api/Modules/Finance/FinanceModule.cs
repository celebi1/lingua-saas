using System.ComponentModel.DataAnnotations;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Infrastructure.Notifications;
using Lingua.Api.Modules.Communication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Modules.Finance;

public enum InstallmentStatus { Pending, Paid, Overdue, Partial }
public enum PaymentMethod { Cash, Card, Transfer }

// ---------- Entities ----------
public class StudentContract : TenantEntity
{
    public Guid StudentId { get; set; }
    public Guid? ClassId { get; set; }
    public string CourseLabel { get; set; } = "";
    public decimal TotalAmount { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal DownPayment { get; set; }
    public int InstallmentCount { get; set; }
    public DateTime FirstDueDateUtc { get; set; }
    public string? Note { get; set; }
    public Guid CreatedBy { get; set; }
    public List<Installment> Installments { get; set; } = [];
}

public class Installment : TenantEntity
{
    public Guid ContractId { get; set; }
    public int InstallmentNo { get; set; }
    public DateTime DueDateUtc { get; set; }
    public decimal Amount { get; set; }
    public decimal PaidAmount { get; set; }
    public InstallmentStatus Status { get; set; } = InstallmentStatus.Pending;
    /// <summary>UTC date the last reminder was sent, ensuring at most 1 reminder per day per installment.</summary>
    public DateOnly? LastRemindedDateUtc { get; set; }
}

public class PaymentTransaction : TenantEntity
{
    public Guid InstallmentId { get; set; }
    public Guid ContractId { get; set; }
    public Guid StudentId { get; set; }
    public decimal Amount { get; set; }
    public PaymentMethod Method { get; set; }
    public string ReceiptNo { get; set; } = "";
    public string? Note { get; set; }
    public Guid CollectedBy { get; set; }
    public DateTime PaidAtUtc { get; set; } = DateTime.UtcNow;
}

// ---------- DTOs ----------
public record CreateContractDto(
    [Required] Guid StudentId, Guid? ClassId, [MaxLength(150)] string? CourseLabel,
    [Range(0.01, 10_000_000)] decimal TotalAmount, [Range(0, 10_000_000)] decimal DiscountAmount,
    [Range(0, 10_000_000)] decimal DownPayment, [Range(0, 60)] int InstallmentCount,
    DateTimeOffset FirstDueDate, [MaxLength(500)] string? Note);

public record PayInstallmentDto([Range(0.01, 10_000_000)] decimal Amount, [Required] PaymentMethod Method, [MaxLength(300)] string? Note);

public record InstallmentDto(Guid Id, Guid ContractId, int InstallmentNo, DateTime DueDateUtc, decimal Amount, decimal PaidAmount, InstallmentStatus Status);
public record ContractDto(
    Guid Id, Guid StudentId, string StudentName, Guid? ClassId, string? ClassName, string CourseLabel,
    decimal TotalAmount, decimal DiscountAmount, decimal DownPayment, decimal NetAmount, decimal PaidTotal, decimal RemainingTotal,
    int InstallmentCount, DateTime FirstDueDateUtc, string? Note, DateTime CreatedAtUtc, List<InstallmentDto> Installments);

public record PaymentTransactionDto(
    Guid Id, Guid InstallmentId, Guid ContractId, Guid StudentId, string StudentName,
    decimal Amount, PaymentMethod Method, string ReceiptNo, string? Note, string CollectedByName, DateTime PaidAtUtc);

public record CashFlowSummaryDto(
    decimal CollectedThisMonth, decimal PendingTotal, decimal OverdueTotal,
    int TotalContracts, int OverdueInstallmentCount, int ActiveStudentContracts);

// ---------- Service ----------
public class FinanceService(AppDbContext db, ITenantContext tenant)
{
    public async Task<CashFlowSummaryDto> GetSummaryAsync()
    {
        var now = Utc.Now;
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var collected = await db.PaymentTransactions.Where(t => t.PaidAtUtc >= monthStart).SumAsync(t => (decimal?)t.Amount) ?? 0m;
        var installments = await db.Installments.Select(i => new { i.Amount, i.PaidAmount, i.Status, i.DueDateUtc }).ToListAsync();

        var pending = 0m; var overdue = 0m; var overdueCount = 0;
        foreach (var i in installments)
        {
            var rem = Math.Max(0, i.Amount - i.PaidAmount);
            if (rem == 0 || i.Status == InstallmentStatus.Paid) continue;
            if (i.Status == InstallmentStatus.Overdue || i.DueDateUtc.Date < now.Date)
            {
                overdue += rem; overdueCount++;
            }
            else pending += rem;
        }
        var totalContracts = await db.StudentContracts.CountAsync();
        var active = await db.Installments.Where(i => i.Status != InstallmentStatus.Paid).Select(i => i.ContractId).Distinct().CountAsync();
        return new(collected, pending, overdue, totalContracts, overdueCount, active);
    }

    public async Task<ContractDto> CreateContractAsync(CreateContractDto dto)
    {
        var student = await db.Users.FirstOrDefaultAsync(u => u.Id == dto.StudentId && u.Role == Roles.Student)
            ?? throw AppException.NotFound("Öğrenci");
        string? className = null;
        if (dto.ClassId is { } cid)
        {
            className = (await db.Classes.FirstOrDefaultAsync(c => c.Id == cid) ?? throw AppException.NotFound("Sınıf")).Name;
        }
        var net = dto.TotalAmount - dto.DiscountAmount;
        if (net <= 0) throw AppException.BadRequest("Net tutar (toplam - indirim) 0'dan büyük olmalıdır.");
        var remaining = net - dto.DownPayment;
        if (remaining < 0) throw AppException.BadRequest("Peşinat net tutarı aşamaz.");
        if (remaining > 0 && dto.InstallmentCount < 1) throw AppException.BadRequest("Kalan tutar için en az 1 taksit gereklidir.");

        var firstDue = DateTime.SpecifyKind(Utc.From(dto.FirstDueDate).Date, DateTimeKind.Utc);
        var contract = new StudentContract
        {
            StudentId = student.Id, ClassId = dto.ClassId,
            CourseLabel = string.IsNullOrWhiteSpace(dto.CourseLabel) ? (className ?? "Genel Kurs") : dto.CourseLabel.Trim(),
            TotalAmount = dto.TotalAmount, DiscountAmount = dto.DiscountAmount, DownPayment = dto.DownPayment,
            InstallmentCount = remaining > 0 ? dto.InstallmentCount : 0, FirstDueDateUtc = firstDue,
            Note = dto.Note?.Trim(), CreatedBy = tenant.RequireUserId()
        };

        if (remaining > 0)
        {
            var baseAmt = Math.Floor((remaining / dto.InstallmentCount) * 100m) / 100m;
            var diff = remaining - baseAmt * dto.InstallmentCount;
            for (var i = 1; i <= dto.InstallmentCount; i++)
            {
                var amt = i == dto.InstallmentCount ? baseAmt + diff : baseAmt;
                contract.Installments.Add(new Installment
                {
                    InstallmentNo = i, DueDateUtc = firstDue.AddMonths(i - 1),
                    Amount = amt, PaidAmount = 0, Status = InstallmentStatus.Pending
                });
            }
        }
        db.StudentContracts.Add(contract);
        await db.SaveChangesAsync();
        return (await MapContractsAsync([contract])).First();
    }

    public async Task<List<ContractDto>> ListContractsAsync(Guid? studentId)
    {
        var q = db.StudentContracts.Include(c => c.Installments).AsQueryable();
        if (studentId is { } sid) q = q.Where(c => c.StudentId == sid);
        var list = await q.OrderByDescending(c => c.CreatedAtUtc).ToListAsync();
        return await MapContractsAsync(list);
    }

    public async Task<List<ContractDto>> ListForStudentAsync(Guid studentId)
    {
        var me = tenant.RequireUserId();
        var ok = tenant.Role switch
        {
            Roles.Director or Roles.SuperAdmin => true,
            Roles.Student => me == studentId,
            Roles.Parent => await db.ParentStudents.AnyAsync(p => p.ParentUserId == me && p.StudentUserId == studentId),
            _ => false
        };
        if (!ok) throw AppException.Forbidden();
        return await ListContractsAsync(studentId);
    }

    public async Task<PaymentTransactionDto> PayInstallmentAsync(Guid installmentId, PayInstallmentDto dto)
    {
        var inst = await db.Installments.FirstOrDefaultAsync(i => i.Id == installmentId) ?? throw AppException.NotFound("Taksit");
        var contract = await db.StudentContracts.FirstAsync(c => c.Id == inst.ContractId);
        var remaining = inst.Amount - inst.PaidAmount;
        if (remaining <= 0) throw AppException.Conflict("Bu taksit zaten tamamen ödenmiş.");
        if (dto.Amount > remaining) throw AppException.BadRequest($"Ödeme tutarı kalan borcu ({remaining:N2}) aşamaz.");

        var now = Utc.Now;
        var me = tenant.RequireUserId();
        var tx = new PaymentTransaction
        {
            InstallmentId = inst.Id, ContractId = contract.Id, StudentId = contract.StudentId,
            Amount = dto.Amount, Method = dto.Method,
            ReceiptNo = $"MKB-{now:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}",
            Note = dto.Note?.Trim(), CollectedBy = me, PaidAtUtc = now
        };
        db.PaymentTransactions.Add(tx);

        inst.PaidAmount += dto.Amount;
        inst.Status = inst.PaidAmount >= inst.Amount ? InstallmentStatus.Paid : InstallmentStatus.Partial;
        await db.SaveChangesAsync();

        var names = await db.Users.Where(u => u.Id == contract.StudentId || u.Id == me).ToDictionaryAsync(u => u.Id, u => u.FullName);
        return new(tx.Id, tx.InstallmentId, tx.ContractId, tx.StudentId, names.GetValueOrDefault(tx.StudentId, ""),
            tx.Amount, tx.Method, tx.ReceiptNo, tx.Note, names.GetValueOrDefault(me, ""), tx.PaidAtUtc);
    }

    public async Task<List<PaymentTransactionDto>> ListTransactionsAsync()
    {
        var rows = await (from t in db.PaymentTransactions.OrderByDescending(x => x.PaidAtUtc).Take(100)
                          join s in db.Users on t.StudentId equals s.Id
                          join c in db.Users on t.CollectedBy equals c.Id
                          select new PaymentTransactionDto(t.Id, t.InstallmentId, t.ContractId, t.StudentId, s.FullName,
                              t.Amount, t.Method, t.ReceiptNo, t.Note, c.FullName, t.PaidAtUtc)).ToListAsync();
        return rows;
    }

    private async Task<List<ContractDto>> MapContractsAsync(List<StudentContract> list)
    {
        var sIds = list.Select(c => c.StudentId).Distinct().ToList();
        var cIds = list.Where(c => c.ClassId != null).Select(c => c.ClassId!.Value).Distinct().ToList();
        var sNames = await db.Users.Where(u => sIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName);
        var cNames = await db.Classes.Where(c => cIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, c => c.Name);

        return list.Select(c =>
        {
            var net = c.TotalAmount - c.DiscountAmount;
            var instPaid = c.Installments.Sum(i => i.PaidAmount);
            var paidTotal = c.DownPayment + instPaid;
            var rem = Math.Max(0, net - paidTotal);
            return new ContractDto(
                c.Id, c.StudentId, sNames.GetValueOrDefault(c.StudentId, ""), c.ClassId,
                c.ClassId is { } cid ? cNames.GetValueOrDefault(cid) : null, c.CourseLabel,
                c.TotalAmount, c.DiscountAmount, c.DownPayment, net, paidTotal, rem,
                c.InstallmentCount, c.FirstDueDateUtc, c.Note, c.CreatedAtUtc,
                c.Installments.OrderBy(i => i.InstallmentNo)
                    .Select(i => new InstallmentDto(i.Id, i.ContractId, i.InstallmentNo, i.DueDateUtc, i.Amount, i.PaidAmount, i.Status)).ToList());
        }).ToList();
    }
}

// ---------- Daily Hangfire Job ----------
/// <summary>Marks past-due installments Overdue and reminds parents (due within 3 days or overdue) at most once per UTC day.</summary>
public class InstallmentReminderJob(
    AppDbContext db, ITenantContextSetter tenantSetter, INotificationDispatcher dispatcher, ILogger<InstallmentReminderJob> log)
{
    public async Task RunAsync()
    {
        var today = DateOnly.FromDateTime(Utc.Now);
        var tenantIds = await db.Tenants.Where(t => t.IsActive).Select(t => t.Id).ToListAsync();

        foreach (var tid in tenantIds)
        {
            tenantSetter.Use(tid);
            var notifCfg = await db.TenantNotificationSettings.FirstOrDefaultAsync();
            var daysBefore = Math.Clamp(notifCfg?.PaymentReminderDaysBefore ?? 3, 0, 30);
            var horizon = DateTime.SpecifyKind(today.AddDays(daysBefore).ToDateTime(TimeOnly.MaxValue), DateTimeKind.Utc);
            var due = await (from i in db.Installments
                             join c in db.StudentContracts on i.ContractId equals c.Id
                             where i.Status != InstallmentStatus.Paid && i.DueDateUtc <= horizon
                             select new { Inst = i, c.StudentId, c.CourseLabel }).ToListAsync();
            if (due.Count == 0) continue;

            var sIds = due.Select(x => x.StudentId).Distinct().ToList();
            var sNames = await db.Users.Where(u => sIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName);
            var links = await db.ParentStudents.Where(p => sIds.Contains(p.StudentUserId)).ToListAsync();

            var toDispatch = new List<(AppNotification Notif, Guid TenantId)>();
            foreach (var row in due)
            {
                var inst = row.Inst;
                var dueDate = DateOnly.FromDateTime(inst.DueDateUtc);
                var isOverdue = dueDate < today;
                if (isOverdue && inst.Status != InstallmentStatus.Overdue)
                    inst.Status = InstallmentStatus.Overdue;

                if (inst.LastRemindedDateUtc == today) continue; // At most once per day per installment.

                var rem = inst.Amount - inst.PaidAmount;
                var sName = sNames.GetValueOrDefault(row.StudentId, "Öğrenci");
                var title = isOverdue ? "Geciken taksit hatırlatması" : "Yaklaşan taksit hatırlatması";
                var tpl = notifCfg?.TemplatePayment;
                var body = !string.IsNullOrWhiteSpace(tpl)
                    ? tpl.Replace("{OgrenciAdi}", sName).Replace("{Tarih}", dueDate.ToString("dd.MM.yyyy")).Replace("{Sinif}", row.CourseLabel).Replace("{Tutar}", rem.ToString("N2"))
                    : (isOverdue
                        ? $"{sName} ({row.CourseLabel}) {inst.InstallmentNo}. taksiti ({rem:N2} TL) gecikmiştir. Vade: {dueDate:dd.MM.yyyy}."
                        : $"{sName} ({row.CourseLabel}) {inst.InstallmentNo}. taksitinin ({rem:N2} TL) vadesi yaklaşıyor: {dueDate:dd.MM.yyyy}.");

                foreach (var p in links.Where(l => l.StudentUserId == row.StudentId))
                {
                    var n = new AppNotification { UserId = p.ParentUserId, Type = "InstallmentReminder", Title = title, Body = body, RelatedId = inst.Id };
                    db.AppNotifications.Add(n);
                    toDispatch.Add((n, tid));
                }
                inst.LastRemindedDateUtc = today;
            }
            await db.SaveChangesAsync();

            foreach (var (n, t) in toDispatch)
            {
                await dispatcher.DispatchAsync(new NotificationDispatchRequest(
                    t, n.UserId, n.Id, n.Type, n.Title, n.Body,
                    new() { ["route"] = "finance" }, SendSms: true, SendEmail: true, SendPush: true));
            }
        }
        log.LogInformation("Daily installment reminder job completed.");
    }
}

// ---------- Controller ----------
[ApiController, Authorize, Route("api/v1/finance")]
public class FinanceController(FinanceService svc) : ControllerBase
{
    [HttpGet("summary"), Authorize(Roles = Roles.Director)]
    public async Task<IActionResult> Summary() => Ok(await svc.GetSummaryAsync());

    [HttpGet("contracts"), Authorize(Roles = Roles.Director)]
    public async Task<IActionResult> Contracts([FromQuery] Guid? studentId) => Ok(await svc.ListContractsAsync(studentId));

    [HttpPost("contracts"), Authorize(Roles = Roles.Director)]
    public async Task<IActionResult> CreateContract(CreateContractDto dto) => Ok(await svc.CreateContractAsync(dto));

    [HttpPost("installments/{id:guid}/pay"), Authorize(Roles = Roles.Director)]
    public async Task<IActionResult> Pay(Guid id, PayInstallmentDto dto) => Ok(await svc.PayInstallmentAsync(id, dto));

    [HttpGet("transactions"), Authorize(Roles = Roles.Director)]
    public async Task<IActionResult> Transactions() => Ok(await svc.ListTransactionsAsync());

    [HttpGet("students/{studentId:guid}")]
    public async Task<IActionResult> ForStudent(Guid studentId) => Ok(await svc.ListForStudentAsync(studentId));
}
