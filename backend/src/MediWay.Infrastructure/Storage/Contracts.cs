namespace MediWay.Infrastructure.Storage;

/// <summary>Object-storage configuration (bound from the <c>FileStorage</c> section).</summary>
public sealed class FileStorageOptions
{
    public const string SectionName = "FileStorage";

    /// <summary>S3 endpoint. Dev: LocalStack (http://localhost:4566). Prod: real S3/MinIO URL.</summary>
    public string ServiceUrl { get; set; } = "http://localhost:4566";

    public string AccessKey { get; set; } = "test";

    public string SecretKey { get; set; } = "test";

    public string Bucket { get; set; } = "mediway-docs";

    /// <summary>Path-style addressing required for LocalStack/MinIO.</summary>
    public bool ForcePathStyle { get; set; } = true;
}

/// <summary>
/// Provider-agnostic object storage. Files are encrypted by the caller (application layer)
/// BEFORE being handed here; the store only ever sees ciphertext.
/// </summary>
public interface IFileStorage
{
    Task EnsureBucketAsync(CancellationToken cancellationToken = default);

    Task PutAsync(string key, Stream encryptedContent, string contentType, CancellationToken cancellationToken = default);

    Task<Stream> GetAsync(string key, CancellationToken cancellationToken = default);

    Task DeleteAsync(string key, CancellationToken cancellationToken = default);
}

/// <summary>Result of a malware scan.</summary>
public sealed record VirusScanResult(bool IsClean, string? ThreatName = null);

/// <summary>Malware-scan hook for uploaded documents.</summary>
public interface IVirusScanner
{
    Task<VirusScanResult> ScanAsync(Stream stream, string fileName, CancellationToken cancellationToken = default);
}

/// <summary>Default no-op scanner; swap for a ClamAV/ICAP-backed implementation later.</summary>
public sealed class NoOpVirusScanner : IVirusScanner
{
    public Task<VirusScanResult> ScanAsync(Stream stream, string fileName, CancellationToken cancellationToken = default) =>
        Task.FromResult(new VirusScanResult(IsClean: true));
}
