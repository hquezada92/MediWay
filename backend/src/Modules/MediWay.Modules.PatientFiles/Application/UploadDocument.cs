using System.Security.Cryptography;
using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Infrastructure.Security;
using MediWay.Infrastructure.Storage;
using MediWay.Modules.PatientFiles.Domain;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace MediWay.Modules.PatientFiles.Application;

public sealed record UploadDocumentCommand(
    Guid PatientFileId,
    string FileName,
    string ContentType,
    byte[] Content,
    Guid? AppointmentId = null,
    Guid? AppointmentTestId = null) : IRequest<Result<DocumentResponse>>;

public sealed class UploadDocumentCommandValidator : AbstractValidator<UploadDocumentCommand>
{
    public static readonly IReadOnlySet<string> AllowedContentTypes = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "application/pdf",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "image/png",
        "image/jpeg",
    };

    public const int MaxBytes = 10 * 1024 * 1024; // 10 MB

    public UploadDocumentCommandValidator()
    {
        RuleFor(x => x.PatientFileId).NotEmpty();
        RuleFor(x => x.FileName).NotEmpty().MaximumLength(260);
        RuleFor(x => x.ContentType).Must(c => AllowedContentTypes.Contains(c))
            .WithMessage("Unsupported file type. Allowed: pdf, doc, docx, png, jpg/jpeg.");
        RuleFor(x => x.Content).NotEmpty().WithMessage("File content is required.");
        RuleFor(x => x.Content.Length).LessThanOrEqualTo(MaxBytes)
            .WithMessage($"File exceeds the {MaxBytes / (1024 * 1024)} MB limit.");
    }
}

/// <summary>
/// Secure upload pipeline: validate type/size -> virus-scan hook -> hash -> encrypt at the
/// application layer -> store ciphertext in object storage -> persist metadata in PostgreSQL.
/// </summary>
public sealed class UploadDocumentCommandHandler : IRequestHandler<UploadDocumentCommand, Result<DocumentResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly IFileStorage _storage;
    private readonly IEncryptionService _encryption;
    private readonly IVirusScanner _scanner;
    private readonly FileStorageOptions _options;

    public UploadDocumentCommandHandler(
        MediWayDbContext db,
        IFileStorage storage,
        IEncryptionService encryption,
        IVirusScanner scanner,
        IOptions<FileStorageOptions> options)
    {
        _db = db;
        _storage = storage;
        _encryption = encryption;
        _scanner = scanner;
        _options = options.Value;
    }

    public async Task<Result<DocumentResponse>> Handle(UploadDocumentCommand request, CancellationToken cancellationToken)
    {
        if (!FileSignatureValidator.Matches(request.ContentType, request.Content))
        {
            return Result.Failure<DocumentResponse>(
                "invalid_file_signature",
                "File content does not match the declared content type.");
        }

        var file = await _db.Set<PatientFile>()
            .FirstOrDefaultAsync(f => f.Id == request.PatientFileId, cancellationToken);
        if (file is null)
        {
            return Result.Failure<DocumentResponse>("not_found", $"Patient file '{request.PatientFileId}' was not found.");
        }

        var scan = await _scanner.ScanAsync(new MemoryStream(request.Content), request.FileName, cancellationToken);
        if (!scan.IsClean)
        {
            return Result.Failure<DocumentResponse>("threat_detected", $"File rejected: {scan.ThreatName ?? "malware detected"}.");
        }

        var hash = Convert.ToHexString(SHA256.HashData(request.Content)).ToLowerInvariant();
        var ciphertext = _encryption.EncryptBytes(request.Content);

        var key = BuildStorageKey(file.TenantId, file.Id, request.FileName);

        await _storage.PutAsync(key, new MemoryStream(ciphertext), request.ContentType, cancellationToken);

        var document = new Document
        {
            Id = Guid.NewGuid(),
            PatientFileId = file.Id,
            FileName = request.FileName,
            ContentType = request.ContentType,
            SizeBytes = request.Content.Length,
            StorageKey = key,
            StorageBucket = _options.Bucket,
            Sha256Hash = hash,
            AppointmentId = request.AppointmentId,
            AppointmentTestId = request.AppointmentTestId,
        };
        _db.Set<Document>().Add(document);
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(document.ToResponse());
    }

    private static string BuildStorageKey(Guid tenantId, Guid patientFileId, string fileName)
    {
        var safe = new string(fileName.Select(c => char.IsLetterOrDigit(c) || c is '.' or '-' ? c : '_').ToArray());
        return $"tenants/{tenantId}/files/{patientFileId}/docs/{Guid.NewGuid()}-{safe}";
    }
}
