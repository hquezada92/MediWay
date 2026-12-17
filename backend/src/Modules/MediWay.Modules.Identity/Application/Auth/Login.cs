using FluentValidation;
using MediWay.Infrastructure.Identity;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Identity.Domain;
using MediWay.Modules.Identity.Services;
using MediWay.SharedKernel.Audit;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace MediWay.Modules.Identity.Application.Auth;

public sealed record LoginCommand(LoginRequest Request) : IRequest<Result<AuthTokensResponse>>;

public sealed class LoginCommandValidator : AbstractValidator<LoginCommand>
{
    public LoginCommandValidator()
    {
        RuleFor(x => x.Request.Email).NotEmpty().EmailAddress();
        RuleFor(x => x.Request.Password).NotEmpty();
    }
}

public sealed class LoginCommandHandler : IRequestHandler<LoginCommand, Result<AuthTokensResponse>>
{
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly MediWayDbContext _db;
    private readonly IJwtTokenGenerator _tokens;
    private readonly JwtOptions _options;
    private readonly IAuditLogger _audit;

    public LoginCommandHandler(
        UserManager<ApplicationUser> userManager,
        MediWayDbContext db,
        IJwtTokenGenerator tokens,
        IOptions<JwtOptions> options,
        IAuditLogger audit)
    {
        _userManager = userManager;
        _db = db;
        _tokens = tokens;
        _options = options.Value;
        _audit = audit;
    }

    public async Task<Result<AuthTokensResponse>> Handle(LoginCommand request, CancellationToken cancellationToken)
    {
        var user = await _userManager.FindByEmailAsync(request.Request.Email);
        if (user is null || !user.IsActive)
        {
            await _audit.LogAsync(new AuditEvent(
                Action: "Auth.LoginFailed",
                EntityType: "Auth",
                EntityId: user?.Id.ToString(),
                TenantId: user?.TenantId,
                ActorUserId: user?.Id.ToString(),
                ActorEmail: user?.Email,
                Details: user is null ? "reason=unknown_account" : "reason=inactive_account"), cancellationToken);

            // Same message for unknown/inactive to avoid user enumeration.
            return Result.Failure<AuthTokensResponse>("invalid_credentials", "Invalid email or password.");
        }

        if (await _userManager.IsLockedOutAsync(user))
        {
            await _audit.LogAsync(new AuditEvent(
                Action: "Auth.LoginFailed",
                EntityType: "Auth",
                EntityId: user.Id.ToString(),
                TenantId: user.TenantId,
                ActorUserId: user.Id.ToString(),
                ActorEmail: user.Email,
                Details: "reason=locked_out"), cancellationToken);

            // Same generic error to prevent account-state enumeration.
            return Result.Failure<AuthTokensResponse>("invalid_credentials", "Invalid email or password.");
        }

        var passwordOk = await _userManager.CheckPasswordAsync(user, request.Request.Password);
        if (!passwordOk)
        {
            await _userManager.AccessFailedAsync(user);

            await _audit.LogAsync(new AuditEvent(
                Action: "Auth.LoginFailed",
                EntityType: "Auth",
                EntityId: user.Id.ToString(),
                TenantId: user.TenantId,
                ActorUserId: user.Id.ToString(),
                ActorEmail: user.Email,
                Details: "reason=invalid_password"), cancellationToken);

            return Result.Failure<AuthTokensResponse>("invalid_credentials", "Invalid email or password.");
        }

        await _userManager.ResetAccessFailedCountAsync(user);

        var roles = await _userManager.GetRolesAsync(user);
        var accessToken = _tokens.GenerateAccessToken(user, roles);

        var opaque = RefreshTokenFactory.CreateOpaque();
        var refresh = new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TenantId = user.TenantId,
            TokenHash = RefreshTokenFactory.Hash(opaque),
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(_options.RefreshTokenDays),
            CreatedAt = DateTimeOffset.UtcNow,
        };
        _db.Set<RefreshToken>().Add(refresh);
        await _db.SaveChangesAsync(cancellationToken);

        await _audit.LogAsync(new AuditEvent(
            Action: "Auth.LoginSucceeded",
            EntityType: "Auth",
            EntityId: user.Id.ToString(),
            TenantId: user.TenantId,
            ActorUserId: user.Id.ToString(),
            ActorEmail: user.Email), cancellationToken);

        return Result.Success(new AuthTokensResponse(
            accessToken,
            opaque,
            _tokens.AccessTokenExpiry()));
    }
}
