using System.Text;
using System.Text.Json.Serialization;
using Lingua.Api.Common;
using Lingua.Api.Data;
using Lingua.Api.Modules.Academic;
using Lingua.Api.Modules.AiImport;
using Lingua.Api.Modules.Attendance;
using Lingua.Api.Modules.Auth;
using Lingua.Api.Modules.Communication;
using Lingua.Api.Modules.Compliance;
using Lingua.Api.Modules.Crm;
using Lingua.Api.Modules.Exams;
using Lingua.Api.Modules.Finance;
using Lingua.Api.Modules.Reports;
using Lingua.Api.Modules.Scheduling;
using Lingua.Api.Modules.Settings;
using Lingua.Api.Modules.Tenants;
using Lingua.Api.Modules.Exams.Storage;
using Lingua.Api.Modules.Games;
using Lingua.Api.Hubs;
using Lingua.Api.Infrastructure.Notifications;
using Lingua.Api.Infrastructure.Tts;
using Lingua.Api.Jobs;
using Hangfire;
using Hangfire.PostgreSql;
using Lingua.Api.Data.Seed;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<TenantContext>();
builder.Services.AddScoped<ITenantContext>(sp => sp.GetRequiredService<TenantContext>());
builder.Services.AddScoped<ITenantContextSetter>(sp => sp.GetRequiredService<TenantContext>());

builder.Services.AddDbContext<AppDbContext>(o =>
    o.UseNpgsql(builder.Configuration.GetConnectionString("Default")));

// Modules
builder.Services.AddScoped<AuthService>();
builder.Services.AddScoped<TenantService>();
builder.Services.AddScoped<AttendanceService>();
builder.Services.AddScoped<AttendanceNotificationJob>();
builder.Services.AddScoped<ClassAccess>();
builder.Services.AddScoped<CurriculumService>();
builder.Services.AddScoped<ClassService>();
builder.Services.AddScoped<HomeworkService>();
builder.Services.AddScoped<ExamService>();
builder.Services.AddScoped<GameContentService>();
builder.Services.AddScoped<GameSessionService>();
builder.Services.AddScoped<GameAssignmentService>();
builder.Services.AddScoped<GameReportService>();
builder.Services.AddScoped<GameProfileAndCatalogService>();
builder.Services.AddSingleton<LiveArenaStateStore>();
builder.Services.AddScoped<LiveArenaService>();
builder.Services.AddScoped<StreakService>();
builder.Services.AddScoped<WeeklyParentDigestJob>();
builder.Services.AddScoped<ChatService>();
builder.Services.AddScoped<AppointmentService>();
builder.Services.AddScoped<AppointmentNotificationJob>();
builder.Services.AddScoped<FinanceService>();
builder.Services.AddScoped<InstallmentReminderJob>();
builder.Services.AddScoped<SchedulingService>();
builder.Services.AddScoped<ISmsSender, TenantSmsSender>();
builder.Services.AddScoped<SettingsService>();
builder.Services.AddScoped<CrmService>();
builder.Services.AddScoped<ReportService>();
builder.Services.AddScoped<IAiContentExtractor, GeminiVisionExtractor>();
builder.Services.AddScoped<IAiContentExtractor, OpenAiVisionExtractor>();
builder.Services.AddScoped<AiImportService>();
builder.Services.AddScoped<ComplianceService>();

builder.Services.AddSignalR().AddJsonProtocol(o =>
    o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddHangfire(c => c
    .SetDataCompatibilityLevel(CompatibilityLevel.Version_180)
    .UseSimpleAssemblyNameTypeSerializer()
    .UseRecommendedSerializerSettings()
    .UsePostgreSqlStorage(o => o.UseNpgsqlConnection(builder.Configuration.GetConnectionString("Default"))));
builder.Services.AddHangfireServer();
// File storage: STORAGE_PROVIDER=R2 (or S3) -> Cloudflare R2 / S3, otherwise local wwwroot/uploads.
builder.Services.AddHttpClient();
var storageProvider = (builder.Configuration["STORAGE_PROVIDER"] ?? Environment.GetEnvironmentVariable("STORAGE_PROVIDER") ?? "Local").Trim();
if (storageProvider.Equals("R2", StringComparison.OrdinalIgnoreCase) || storageProvider.Equals("S3", StringComparison.OrdinalIgnoreCase))
{
    var s3Opts = builder.Configuration.GetSection("Storage:R2").Get<S3StorageOptions>() ?? new S3StorageOptions();
    builder.Services.AddSingleton(s3Opts);
    builder.Services.AddScoped<IFileStorageService, S3FileStorageService>();
}
else
{
    builder.Services.AddScoped<IFileStorageService, LocalFileStorageService>();
}

// Notification providers (SMS, SMTP, Firebase Push) with safe DB fallback when keys are absent.
builder.Services.AddScoped<ISmsProvider, NetgsmSmsProvider>();
builder.Services.AddScoped<ISmsProvider, IletiMerkeziSmsProvider>();
builder.Services.AddScoped<IEmailProvider, SmtpEmailProvider>();
builder.Services.AddScoped<IPushProvider, FirebasePushProvider>();
builder.Services.AddScoped<INotificationDispatcher, NotificationDispatcher>();

// 6-language Azure Neural TTS cache generator.
builder.Services.AddScoped<ITtsGeneratorService, AzureNeuralTtsService>();
builder.Services.AddScoped<TtsGenerationJob>();

var jwt = builder.Configuration.GetSection("Jwt");
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidIssuer = jwt["Issuer"],
        ValidAudience = jwt["Audience"],
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt["Key"] ?? throw new InvalidOperationException("Jwt:Key missing"))),
        NameClaimType = "sub",
        RoleClaimType = "role",
        ClockSkew = TimeSpan.FromMinutes(1)
    };
    // Browsers can't set headers on WebSocket connections: SignalR sends the JWT as ?access_token=
    o.Events = new JwtBearerEvents
    {
        OnMessageReceived = ctx =>
        {
            var token = ctx.Request.Query["access_token"];
            if (!string.IsNullOrEmpty(token) && ctx.HttpContext.Request.Path.StartsWithSegments("/hubs"))
                ctx.Token = token;
            return Task.CompletedTask;
        }
    };
});
builder.Services.AddAuthorization();

builder.Services.AddControllers().AddJsonOptions(o =>
    o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddCors(o => o.AddDefaultPolicy(p =>
{
    var origins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>()
        ?? ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:3000"];
    p.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod().AllowCredentials();
}));
builder.Services.AddSwaggerGen();

var app = builder.Build();

// Trust reverse proxy headers (Coolify / Traefik) for HTTPS & SignalR WebSockets.
var forwarded = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
};
forwarded.KnownNetworks.Clear();
forwarded.KnownProxies.Clear();
app.UseForwardedHeaders(forwarded);

// Automatic migrations & idempotent seeding.
var autoMigrate = app.Environment.IsDevelopment()
    || string.Equals(app.Configuration["AUTO_MIGRATE"] ?? Environment.GetEnvironmentVariable("AUTO_MIGRATE"), "true", StringComparison.OrdinalIgnoreCase);
var seedDemo = app.Environment.IsDevelopment()
    || string.Equals(app.Configuration["SEED_DEMO"] ?? Environment.GetEnvironmentVariable("SEED_DEMO"), "true", StringComparison.OrdinalIgnoreCase);

if (autoMigrate || seedDemo)
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    if (autoMigrate)
    {
        await db.Database.MigrateAsync();
        await GameSeed.SeedAsync(db);
        // Backfill default 6 languages (EN, DE, FR, ES, RU, AR) + A1-C2 levels for all existing tenants.
        var allTenants = await db.Tenants.Select(t => t.Id).ToListAsync();
        db.BypassTenantGuard = true;
        try
        {
            foreach (var tid in allTenants)
                await DefaultLanguageSeeder.EnsureForTenantAsync(db, tid);
        }
        finally
        {
            db.BypassTenantGuard = false;
        }
    }
    if (seedDemo)
    {
        await DevSeed.SeedAsync(db, scope.ServiceProvider.GetRequiredService<ITenantContextSetter>());
    }
}

app.UseMiddleware<ExceptionMiddleware>();
app.UseCors();
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();
app.MapGet("/health", async (AppDbContext db, CancellationToken ct) =>
{
    try
    {
        var ok = await db.Database.CanConnectAsync(ct);
        return ok
            ? Results.Ok(new { status = "ok", db = "connected", utc = DateTime.UtcNow })
            : Results.Json(new { status = "degraded", db = "unreachable", utc = DateTime.UtcNow }, statusCode: 503);
    }
    catch
    {
        return Results.Json(new { status = "degraded", db = "unreachable", utc = DateTime.UtcNow }, statusCode: 503);
    }
}).AllowAnonymous();

app.MapControllers();
app.MapHub<ClassChatHub>("/hubs/class-chat");
app.MapHub<LiveArenaHub>("/hubs/live-arena");

// Daily installment reminder (06:00 UTC = 09:00 TR). Safe when DB is offline during design-time.
app.Lifetime.ApplicationStarted.Register(() =>
{
    try
    {
        RecurringJob.AddOrUpdate<InstallmentReminderJob>(
            "daily-installment-reminders", j => j.RunAsync(), Cron.Daily(6));
        RecurringJob.AddOrUpdate<WeeklyParentDigestJob>(
            "weekly-parent-digest", j => j.RunAsync(), "0 19 * * 0",
            new RecurringJobOptions { TimeZone = StreakService.GetIstanbulTz() });
    }
    catch (Exception ex)
    {
        app.Logger.LogWarning(ex, "Hangfire recurring job kaydı atlandı.");
    }
});

app.Run();
