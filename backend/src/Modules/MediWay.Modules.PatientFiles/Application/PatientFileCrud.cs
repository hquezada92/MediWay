using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.PatientFiles.Domain;
using MediWay.SharedKernel.Common.Paging;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.PatientFiles.Application;

public sealed record CreatePatientFileCommand(CreatePatientFileRequest Request) : IRequest<Result<PatientFileResponse>>;

public sealed class CreatePatientFileCommandValidator : AbstractValidator<CreatePatientFileCommand>
{
    public CreatePatientFileCommandValidator()
    {
        RuleFor(x => x.Request.PatientId).NotEmpty();
        RuleFor(x => x.Request.Title).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Request.Description).MaximumLength(2000);
    }
}

public sealed class CreatePatientFileCommandHandler : IRequestHandler<CreatePatientFileCommand, Result<PatientFileResponse>>
{
    private readonly MediWayDbContext _db;

    public CreatePatientFileCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PatientFileResponse>> Handle(CreatePatientFileCommand request, CancellationToken cancellationToken)
    {
        // Note: no cross-module Patient existence check (modules don't reference each other).
        // PatientId referential integrity is enforced logically (tenant-scoped patient selection
        // in the UI/API); the file itself is stamped with the caller's tenant.
        var file = request.Request.ToEntity();
        _db.Set<PatientFile>().Add(file);
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(file.ToResponse());
    }
}

public sealed record UpdatePatientFileCommand(Guid Id, UpdatePatientFileRequest Request) : IRequest<Result<PatientFileResponse>>;

public sealed class UpdatePatientFileCommandValidator : AbstractValidator<UpdatePatientFileCommand>
{
    public UpdatePatientFileCommandValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Request.Title).NotEmpty().MaximumLength(200);
    }
}

public sealed class UpdatePatientFileCommandHandler : IRequestHandler<UpdatePatientFileCommand, Result<PatientFileResponse>>
{
    private readonly MediWayDbContext _db;

    public UpdatePatientFileCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PatientFileResponse>> Handle(UpdatePatientFileCommand request, CancellationToken cancellationToken)
    {
        var file = await _db.Set<PatientFile>().FirstOrDefaultAsync(f => f.Id == request.Id, cancellationToken);
        if (file is null)
        {
            return Result.Failure<PatientFileResponse>("not_found", $"Patient file '{request.Id}' was not found.");
        }

        request.Request.Apply(file);
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(file.ToResponse());
    }
}

public sealed record DeletePatientFileCommand(Guid Id) : IRequest<Result>;

public sealed class DeletePatientFileCommandHandler : IRequestHandler<DeletePatientFileCommand, Result>
{
    private readonly MediWayDbContext _db;

    public DeletePatientFileCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result> Handle(DeletePatientFileCommand request, CancellationToken cancellationToken)
    {
        var file = await _db.Set<PatientFile>().FirstOrDefaultAsync(f => f.Id == request.Id, cancellationToken);
        if (file is null)
        {
            return Result.Failure("not_found", $"Patient file '{request.Id}' was not found.");
        }

        _db.Set<PatientFile>().Remove(file); // soft delete; documents cascade logically
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success();
    }
}

public sealed record GetPatientFileQuery(Guid Id) : IRequest<Result<PatientFileResponse>>;

public sealed class GetPatientFileQueryHandler : IRequestHandler<GetPatientFileQuery, Result<PatientFileResponse>>
{
    private readonly MediWayDbContext _db;

    public GetPatientFileQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PatientFileResponse>> Handle(GetPatientFileQuery request, CancellationToken cancellationToken)
    {
        var file = await _db.Set<PatientFile>().AsNoTracking()
            .FirstOrDefaultAsync(f => f.Id == request.Id, cancellationToken);

        return file is null
            ? Result.Failure<PatientFileResponse>("not_found", $"Patient file '{request.Id}' was not found.")
            : Result.Success(file.ToResponse());
    }
}

public sealed record ListPatientFilesQuery(Guid? PatientId) : PagedQuery, IRequest<Result<PagedResult<PatientFileResponse>>>;

public sealed class ListPatientFilesQueryHandler : IRequestHandler<ListPatientFilesQuery, Result<PagedResult<PatientFileResponse>>>
{
    private readonly MediWayDbContext _db;

    public ListPatientFilesQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PagedResult<PatientFileResponse>>> Handle(ListPatientFilesQuery request, CancellationToken cancellationToken)
    {
        var query = _db.Set<PatientFile>().AsNoTracking().AsQueryable();

        if (request.PatientId is not null)
        {
            query = query.Where(f => f.PatientId == request.PatientId);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var entities = await query
            .OrderByDescending(f => f.CreatedAt)
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToListAsync(cancellationToken);

        var items = entities.Select(f => f.ToResponse()).ToList();

        return Result.Success(new PagedResult<PatientFileResponse>(items, request.Page, request.PageSize, totalCount));
    }
}
