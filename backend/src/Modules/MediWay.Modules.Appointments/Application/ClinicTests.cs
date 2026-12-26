using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Appointments.Domain;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Appointments.Application;

public sealed record ClinicTestResponse(
    Guid Id,
    string Name,
    string? Category,
    string? DefaultNotes,
    bool IsActive,
    DateTimeOffset CreatedAt);

public sealed record CreateClinicTestRequest(string Name, string? Category, string? DefaultNotes);

public sealed record UpdateClinicTestRequest(string Name, string? Category, string? DefaultNotes, bool IsActive);

internal static class ClinicTestMappings
{
    public static ClinicTestResponse ToResponse(this ClinicTest t) =>
        new(t.Id, t.Name, t.Category, t.DefaultNotes, t.IsActive, t.CreatedAt);
}

public sealed record ListClinicTestsQuery(bool IncludeInactive = false) : IRequest<Result<IReadOnlyList<ClinicTestResponse>>>;

public sealed class ListClinicTestsQueryHandler
    : IRequestHandler<ListClinicTestsQuery, Result<IReadOnlyList<ClinicTestResponse>>>
{
    private readonly MediWayDbContext _db;

    public ListClinicTestsQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<IReadOnlyList<ClinicTestResponse>>> Handle(
        ListClinicTestsQuery request, CancellationToken cancellationToken)
    {
        var query = _db.Set<ClinicTest>().AsNoTracking().AsQueryable();

        if (!request.IncludeInactive)
        {
            query = query.Where(t => t.IsActive);
        }

        var items = await query
            .OrderBy(t => t.Category ?? string.Empty)
            .ThenBy(t => t.Name)
            .ToListAsync(cancellationToken);

        return Result.Success<IReadOnlyList<ClinicTestResponse>>(items.Select(t => t.ToResponse()).ToList());
    }
}

public sealed record CreateClinicTestCommand(CreateClinicTestRequest Request) : IRequest<Result<ClinicTestResponse>>;

public sealed class CreateClinicTestCommandValidator : AbstractValidator<CreateClinicTestCommand>
{
    public CreateClinicTestCommandValidator()
    {
        RuleFor(x => x.Request.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Request.Category).MaximumLength(100);
        RuleFor(x => x.Request.DefaultNotes).MaximumLength(2000);
    }
}

public sealed class CreateClinicTestCommandHandler
    : IRequestHandler<CreateClinicTestCommand, Result<ClinicTestResponse>>
{
    private readonly MediWayDbContext _db;

    public CreateClinicTestCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<ClinicTestResponse>> Handle(
        CreateClinicTestCommand request, CancellationToken cancellationToken)
    {
        var name = request.Request.Name.Trim();
        var lower = name.ToLowerInvariant();

        var exists = await _db.Set<ClinicTest>().AsNoTracking()
            .AnyAsync(t => t.Name.ToLower() == lower, cancellationToken);
        if (exists)
        {
            return Result.Failure<ClinicTestResponse>("conflict", $"A test named '{name}' already exists for this clinic.");
        }

        var entity = new ClinicTest
        {
            Id = Guid.NewGuid(),
            Name = name,
            Category = string.IsNullOrWhiteSpace(request.Request.Category) ? null : request.Request.Category.Trim(),
            DefaultNotes = string.IsNullOrWhiteSpace(request.Request.DefaultNotes) ? null : request.Request.DefaultNotes.Trim(),
            IsActive = true,
        };

        _db.Set<ClinicTest>().Add(entity);
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(entity.ToResponse());
    }
}

public sealed record UpdateClinicTestCommand(Guid Id, UpdateClinicTestRequest Request)
    : IRequest<Result<ClinicTestResponse>>;

public sealed class UpdateClinicTestCommandValidator : AbstractValidator<UpdateClinicTestCommand>
{
    public UpdateClinicTestCommandValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Request.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Request.Category).MaximumLength(100);
        RuleFor(x => x.Request.DefaultNotes).MaximumLength(2000);
    }
}

public sealed class UpdateClinicTestCommandHandler
    : IRequestHandler<UpdateClinicTestCommand, Result<ClinicTestResponse>>
{
    private readonly MediWayDbContext _db;

    public UpdateClinicTestCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<ClinicTestResponse>> Handle(
        UpdateClinicTestCommand request, CancellationToken cancellationToken)
    {
        var entity = await _db.Set<ClinicTest>().FirstOrDefaultAsync(t => t.Id == request.Id, cancellationToken);
        if (entity is null)
        {
            return Result.Failure<ClinicTestResponse>("not_found", $"Clinic test '{request.Id}' was not found.");
        }

        var name = request.Request.Name.Trim();
        var lower = name.ToLowerInvariant();

        var duplicate = await _db.Set<ClinicTest>().AsNoTracking()
            .AnyAsync(t => t.Id != request.Id && t.Name.ToLower() == lower, cancellationToken);
        if (duplicate)
        {
            return Result.Failure<ClinicTestResponse>("conflict", $"A test named '{name}' already exists for this clinic.");
        }

        entity.Name = name;
        entity.Category = string.IsNullOrWhiteSpace(request.Request.Category) ? null : request.Request.Category.Trim();
        entity.DefaultNotes = string.IsNullOrWhiteSpace(request.Request.DefaultNotes) ? null : request.Request.DefaultNotes.Trim();
        entity.IsActive = request.Request.IsActive;

        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(entity.ToResponse());
    }
}

public sealed record DeleteClinicTestCommand(Guid Id) : IRequest<Result>;

public sealed class DeleteClinicTestCommandHandler : IRequestHandler<DeleteClinicTestCommand, Result>
{
    private readonly MediWayDbContext _db;

    public DeleteClinicTestCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result> Handle(DeleteClinicTestCommand request, CancellationToken cancellationToken)
    {
        var entity = await _db.Set<ClinicTest>().FirstOrDefaultAsync(t => t.Id == request.Id, cancellationToken);
        if (entity is null)
        {
            return Result.Failure("not_found", $"Clinic test '{request.Id}' was not found.");
        }

        _db.Set<ClinicTest>().Remove(entity); // soft delete
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success();
    }
}
