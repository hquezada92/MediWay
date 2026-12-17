using MediWay.Infrastructure.Persistence;
using MediWay.Infrastructure.Security;
using MediWay.Infrastructure.Storage;
using MediWay.Modules.PatientFiles.Domain;
using MediWay.SharedKernel.Audit;
using MediWay.SharedKernel.Common.Paging;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.PatientFiles.Application;

public sealed record ListDocumentsQuery(Guid PatientFileId) : PagedQuery, IRequest<Result<PagedResult<DocumentResponse>>>;

public sealed class ListDocumentsQueryHandler : IRequestHandler<ListDocumentsQuery, Result<PagedResult<DocumentResponse>>>
{
    private readonly MediWayDbContext _db;

    public ListDocumentsQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PagedResult<DocumentResponse>>> Handle(ListDocumentsQuery request, CancellationToken cancellationToken)
    {
        var query = _db.Set<Document>().AsNoTracking()
            .Where(d => d.PatientFileId == request.PatientFileId);

        var totalCount = await query.CountAsync(cancellationToken);

        var entities = await query
            .OrderByDescending(d => d.CreatedAt)
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToListAsync(cancellationToken);

        var items = entities.Select(d => d.ToResponse()).ToList();

        return Result.Success(new PagedResult<DocumentResponse>(items, request.Page, request.PageSize, totalCount));
    }
}

public sealed record ListDocumentsByAppointmentQuery(Guid AppointmentId)
    : PagedQuery, IRequest<Result<PagedResult<DocumentResponse>>>;

public sealed class ListDocumentsByAppointmentQueryHandler
    : IRequestHandler<ListDocumentsByAppointmentQuery, Result<PagedResult<DocumentResponse>>>
{
    private readonly MediWayDbContext _db;

    public ListDocumentsByAppointmentQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PagedResult<DocumentResponse>>> Handle(ListDocumentsByAppointmentQuery request, CancellationToken cancellationToken)
    {
        var query = _db.Set<Document>().AsNoTracking()
            .Where(d => d.AppointmentId == request.AppointmentId);

        var totalCount = await query.CountAsync(cancellationToken);

        var entities = await query
            .OrderByDescending(d => d.CreatedAt)
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToListAsync(cancellationToken);

        var items = entities.Select(d => d.ToResponse()).ToList();

        return Result.Success(new PagedResult<DocumentResponse>(items, request.Page, request.PageSize, totalCount));
    }
}

public sealed record GetDocumentQuery(Guid Id) : IRequest<Result<DocumentResponse>>;

public sealed class GetDocumentQueryHandler : IRequestHandler<GetDocumentQuery, Result<DocumentResponse>>
{
    private readonly MediWayDbContext _db;

    public GetDocumentQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<DocumentResponse>> Handle(GetDocumentQuery request, CancellationToken cancellationToken)
    {
        var doc = await _db.Set<Document>().AsNoTracking()
            .FirstOrDefaultAsync(d => d.Id == request.Id, cancellationToken);

        return doc is null
            ? Result.Failure<DocumentResponse>("not_found", $"Document '{request.Id}' was not found.")
            : Result.Success(doc.ToResponse());
    }
}

/// <summary>
/// Downloads and DECRYPTS a document. Because files are encrypted at the application layer,
/// storage presigned URLs would only expose ciphertext; authorized callers receive plaintext
/// streamed through the API instead.
/// </summary>
public sealed record DownloadDocumentQuery(Guid Id) : IRequest<Result<DocumentContent>>;

public sealed class DownloadDocumentQueryHandler : IRequestHandler<DownloadDocumentQuery, Result<DocumentContent>>
{
    private readonly MediWayDbContext _db;
    private readonly IFileStorage _storage;
    private readonly IEncryptionService _encryption;
    private readonly IAuditLogger _audit;

    public DownloadDocumentQueryHandler(
        MediWayDbContext db,
        IFileStorage storage,
        IEncryptionService encryption,
        IAuditLogger audit)
    {
        _db = db;
        _storage = storage;
        _encryption = encryption;
        _audit = audit;
    }

    public async Task<Result<DocumentContent>> Handle(DownloadDocumentQuery request, CancellationToken cancellationToken)
    {
        var doc = await _db.Set<Document>().AsNoTracking()
            .FirstOrDefaultAsync(d => d.Id == request.Id, cancellationToken);
        if (doc is null)
        {
            return Result.Failure<DocumentContent>("not_found", $"Document '{request.Id}' was not found.");
        }

        await using var cipherStream = await _storage.GetAsync(doc.StorageKey, cancellationToken);
        using var memory = new MemoryStream();
        await cipherStream.CopyToAsync(memory, cancellationToken);

        var plaintext = _encryption.DecryptBytes(memory.ToArray());

        // Record clinical document access without storing file names (which may contain patient PII).
        await _audit.LogAsync(new AuditEvent(
            Action: "Document.Downloaded",
            EntityType: "Document",
            EntityId: doc.Id.ToString(),
            TenantId: doc.TenantId,
            Details: $"patientFileId={doc.PatientFileId};contentType={doc.ContentType};sizeBytes={doc.SizeBytes}"),
            cancellationToken);

        return Result.Success(new DocumentContent(plaintext, doc.ContentType, doc.FileName));
    }
}

public sealed record DeleteDocumentCommand(Guid Id) : IRequest<Result>;

public sealed class DeleteDocumentCommandHandler : IRequestHandler<DeleteDocumentCommand, Result>
{
    private readonly MediWayDbContext _db;
    private readonly IFileStorage _storage;

    public DeleteDocumentCommandHandler(MediWayDbContext db, IFileStorage storage)
    {
        _db = db;
        _storage = storage;
    }

    public async Task<Result> Handle(DeleteDocumentCommand request, CancellationToken cancellationToken)
    {
        var doc = await _db.Set<Document>().FirstOrDefaultAsync(d => d.Id == request.Id, cancellationToken);
        if (doc is null)
        {
            return Result.Failure("not_found", $"Document '{request.Id}' was not found.");
        }

        _db.Set<Document>().Remove(doc); // soft delete metadata
        await _db.SaveChangesAsync(cancellationToken);

        // Best-effort removal of the ciphertext blob.
        try
        {
            await _storage.DeleteAsync(doc.StorageKey, cancellationToken);
        }
        catch
        {
            // Metadata is already soft-deleted; orphaned blob can be reaped later.
        }

        return Result.Success();
    }
}
