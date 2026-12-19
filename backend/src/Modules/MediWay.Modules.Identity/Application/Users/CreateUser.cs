using FluentValidation;
using MediWay.Infrastructure.Identity;
using MediWay.SharedKernel.Audit;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.MultiTenancy;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Identity;

namespace MediWay.Modules.Identity.Application.Users;

public sealed record CreateUserCommand(CreateUserRequest Request) : IRequest<Result<UserResponse>>;

public sealed class CreateUserCommandValidator : AbstractValidator<CreateUserCommand>
{
    public CreateUserCommandValidator()
    {
        RuleFor(x => x.Request.Email).NotEmpty().EmailAddress();
        RuleFor(x => x.Request.Password).NotEmpty().MinimumLength(8);
        RuleFor(x => x.Request.DisplayName).NotEmpty().MaximumLength(200);
        // AppAdmin is provisioned via seeding only, not through this endpoint.
        RuleFor(x => x.Request.Role)
            .Must(r => r is MediWayRoles.TenantAdmin or MediWayRoles.Doctor or MediWayRoles.Assistant)
            .WithMessage("Role must be TenantAdmin, Doctor or Assistant.");
    }
}

public sealed class CreateUserCommandHandler : IRequestHandler<CreateUserCommand, Result<UserResponse>>
{
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly ITenantContext _tenantContext;
    private readonly ICurrentUser _currentUser;
    private readonly IAuditLogger _audit;

    public CreateUserCommandHandler(
        UserManager<ApplicationUser> userManager,
        ITenantContext tenantContext,
        ICurrentUser currentUser,
        IAuditLogger audit)
    {
        _userManager = userManager;
        _tenantContext = tenantContext;
        _currentUser = currentUser;
        _audit = audit;
    }

    public async Task<Result<UserResponse>> Handle(CreateUserCommand request, CancellationToken cancellationToken)
    {
        var requestedRole = request.Request.Role;
        var isAppAdmin = _currentUser.IsInRole(MediWayRoles.AppAdmin);
        var isTenantAdmin = _currentUser.IsInRole(MediWayRoles.TenantAdmin);
        var isDoctor = _currentUser.IsInRole(MediWayRoles.Doctor);

        var canAssignRole =
            (isAppAdmin && requestedRole is MediWayRoles.TenantAdmin or MediWayRoles.Doctor or MediWayRoles.Assistant)
            || (isTenantAdmin && requestedRole is MediWayRoles.Doctor or MediWayRoles.Assistant)
            || (isDoctor && requestedRole is MediWayRoles.Assistant);

        if (!canAssignRole)
        {
            return Result.Failure<UserResponse>(
                "forbidden",
                $"Your role is not permitted to create '{requestedRole}' accounts.");
        }

        // Only AppAdmin can target an explicit tenant; TenantAdmin and Doctor always create inside their own tenant.
        var tenantId = isAppAdmin
            ? request.Request.TenantId
            : _tenantContext.TenantId;

        if (tenantId is null)
        {
            return Result.Failure<UserResponse>(
                "validation_error",
                "A clinic tenant must be selected for this account.");
        }

        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            UserName = request.Request.Email,
            Email = request.Request.Email,
            EmailConfirmed = true,
            DisplayName = request.Request.DisplayName,
            TenantId = tenantId,
            IsActive = true,
            CreatedAt = DateTimeOffset.UtcNow,
        };

        var created = await _userManager.CreateAsync(user, request.Request.Password);
        if (!created.Succeeded)
        {
            var errors = created.Errors.Select(e => new ResultError(e.Code, e.Description));
            return Result.Failure<UserResponse>(errors);
        }

        await _userManager.AddToRoleAsync(user, request.Request.Role);

        await _audit.LogAsync(new AuditEvent(
            Action: "User.Created",
            EntityType: "User",
            EntityId: user.Id.ToString(),
            TenantId: user.TenantId,
            Details: $"role={request.Request.Role}"), cancellationToken);

        return Result.Success(new UserResponse(
            user.Id,
            user.Email!,
            user.DisplayName,
            user.TenantId,
            [request.Request.Role],
            user.IsActive));
    }
}
