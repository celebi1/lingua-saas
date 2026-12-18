using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Lingua.Api.Common;

namespace Lingua.Api.Modules.Exams.Storage;

/// <summary>Cloud/local agnostic file storage. Controlled via STORAGE_PROVIDER (R2/S3 vs Local).</summary>
public interface IFileStorageService
{
    /// <summary>Saves the stream and returns a public URL (or path) that can be stored in the DB.</summary>
    Task<string> SaveAsync(Stream content, string fileName, string contentType, string folder, CancellationToken ct = default);
    Task DeleteAsync(string url, CancellationToken ct = default);
}

public static class StorageValidation
{
    private static readonly HashSet<string> AllowedExt = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp3", ".wav", ".ogg", ".m4a"];
    public const long MaxBytes = 15 * 1024 * 1024;

    public static (string Ext, string SafeFolder, string TenantPart) Validate(string fileName, string contentType, string folder, Guid? tenantId)
    {
        var ext = Path.GetExtension(fileName).ToLowerInvariant();
        var okType = contentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase)
            || contentType.StartsWith("audio/", StringComparison.OrdinalIgnoreCase);
        if (!AllowedExt.Contains(ext) || !okType)
            throw AppException.BadRequest("Yalnızca görsel (jpg, png, webp, gif) veya ses (mp3, wav, ogg, m4a) dosyaları yüklenebilir.");

        var safeFolder = string.Join('/', folder.Split('/', StringSplitOptions.RemoveEmptyEntries)
            .Select(seg => string.Concat(seg.Where(c => char.IsLetterOrDigit(c) || c is '-' or '_')))
            .Where(seg => seg.Length > 0));
        if (string.IsNullOrEmpty(safeFolder)) safeFolder = "misc";

        return (ext, safeFolder, tenantId is { } tid && tid != Guid.Empty ? tid.ToString("N") : "platform");
    }
}

public class LocalFileStorageService(IWebHostEnvironment env, ITenantContext tenant) : IFileStorageService
{
    private string Root => Path.Combine(env.WebRootPath ?? Path.Combine(env.ContentRootPath, "wwwroot"), "uploads");

    public async Task<string> SaveAsync(Stream content, string fileName, string contentType, string folder, CancellationToken ct = default)
    {
        var (ext, safeFolder, tenantPart) = StorageValidation.Validate(fileName, contentType, folder, tenant.TenantId);
        var dir = Path.Combine(Root, tenantPart, safeFolder.Replace('/', Path.DirectorySeparatorChar));
        Directory.CreateDirectory(dir);

        var name = $"{Guid.NewGuid():N}{ext}";
        var full = Path.Combine(dir, name);
        await using (var fs = File.Create(full))
        {
            await content.CopyToAsync(fs, ct);
            if (fs.Length > StorageValidation.MaxBytes)
            {
                fs.Close();
                File.Delete(full);
                throw AppException.BadRequest("Dosya en fazla 15 MB olabilir.");
            }
        }
        return $"/uploads/{tenantPart}/{safeFolder}/{name}";
    }

    public Task DeleteAsync(string url, CancellationToken ct = default)
    {
        if (!url.StartsWith("/uploads/")) return Task.CompletedTask;
        var rel = url["/uploads/".Length..].Replace('/', Path.DirectorySeparatorChar);
        var full = Path.GetFullPath(Path.Combine(Root, rel));
        if (full.StartsWith(Path.GetFullPath(Root)) && File.Exists(full)) File.Delete(full);
        return Task.CompletedTask;
    }
}

public class S3StorageOptions
{
    public string ServiceURL { get; set; } = "";
    public string BucketName { get; set; } = "";
    public string AccessKeyId { get; set; } = "";
    public string SecretAccessKey { get; set; } = "";
    public string PublicBaseUrl { get; set; } = "";
}

/// <summary>Cloudflare R2 / S3 compatible storage (ForcePathStyle = true, payload signing disabled for R2).</summary>
public class S3FileStorageService : IFileStorageService, IDisposable
{
    private readonly AmazonS3Client _client;
    private readonly S3StorageOptions _opts;
    private readonly ITenantContext _tenant;
    private readonly string _publicBase;

    public S3FileStorageService(S3StorageOptions opts, ITenantContext tenant)
    {
        _opts = opts;
        _tenant = tenant;
        if (string.IsNullOrWhiteSpace(opts.ServiceURL) || string.IsNullOrWhiteSpace(opts.BucketName)
            || string.IsNullOrWhiteSpace(opts.AccessKeyId) || string.IsNullOrWhiteSpace(opts.SecretAccessKey))
            throw new InvalidOperationException("Storage:R2 ayarları eksik (ServiceURL, BucketName, AccessKeyId, SecretAccessKey).");

        var cfg = new AmazonS3Config
        {
            ServiceURL = opts.ServiceURL,
            ForcePathStyle = true,
            AuthenticationRegion = "auto"
        };
        _client = new AmazonS3Client(new BasicAWSCredentials(opts.AccessKeyId, opts.SecretAccessKey), cfg);
        _publicBase = string.IsNullOrWhiteSpace(opts.PublicBaseUrl)
            ? $"{opts.ServiceURL.TrimEnd('/')}/{opts.BucketName}"
            : opts.PublicBaseUrl.TrimEnd('/');
    }

    public async Task<string> SaveAsync(Stream content, string fileName, string contentType, string folder, CancellationToken ct = default)
    {
        var (ext, safeFolder, tenantPart) = StorageValidation.Validate(fileName, contentType, folder, _tenant.TenantId);
        using var ms = new MemoryStream();
        await content.CopyToAsync(ms, ct);
        if (ms.Length > StorageValidation.MaxBytes)
            throw AppException.BadRequest("Dosya en fazla 15 MB olabilir.");
        ms.Position = 0;

        var key = $"{tenantPart}/{safeFolder}/{Guid.NewGuid():N}{ext}";
        await _client.PutObjectAsync(new PutObjectRequest
        {
            BucketName = _opts.BucketName,
            Key = key,
            InputStream = ms,
            ContentType = contentType,
            DisablePayloadSigning = true,
            DisableDefaultChecksumValidation = true
        }, ct);

        return $"{_publicBase}/{key}";
    }

    public async Task DeleteAsync(string url, CancellationToken ct = default)
    {
        var prefix = _publicBase + "/";
        if (!url.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) return;
        var key = url[prefix.Length..];
        if (string.IsNullOrWhiteSpace(key)) return;
        await _client.DeleteObjectAsync(_opts.BucketName, key, ct);
    }

    public void Dispose() => _client.Dispose();
}
