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
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace MediWay.Modules.Identity.Application.Auth;

public sealed record RefreshCommand(RefreshRequest Request) : IRequest<Result<AuthTokensResponse>>;

public sealed class RefreshCommandValidator : AbstractValidator<RefreshCommand>
{
    public RefreshCommandValidator() => RuleFor(x => x.Request.RefreshToken).NotEmpty();
}

/// <summary>Rotates a refresh token: revokes the presented one and issues a new pair.</summary>
public sealed class RefreshCommandHandler : IRequestHandler<RefreshCommand, Result<AuthTokensResponse>>
{
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly MediWayDbContext _db;
    private readonly IJwtTokenGenerator _tokens;
    private readonly JwtOptions _options;
    private readonly IAuditLogger _audit;

    public RefreshCommandHandler(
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

    public async Task<Result<AuthTokensResponse>> Handle(RefreshCommand request, CancellationToken cancellationToken)
    {
        var hash = RefreshTokenFactory.Hash(request.Request.RefreshToken);
        var stored = await _db.Set<RefreshToken>()
            .FirstOrDefaultAsync(t => t.TokenHash == hash, cancellationToken);

        if (stored is null || stored.IsRevoked || stored.IsExpired(DateTimeOffset.UtcNow))
        {
            return Result.Failure<AuthTokensResponse>("invalid_refresh", "Refresh token is invalid, expired or revoked.");
        }

        var user = await _userManager.FindByIdAsync(stored.UserId.ToString());
        if (user is null || !user.IsActive)
        {
            return Result.Failure<AuthTokensResponse>("invalid_refresh", "Refresh token is invalid, expired or revoked.");
        }

        // Rotate: revoke presented token, issue a replacement.
        var now = DateTimeOffset.UtcNow;
        stored.RevokedAt = now;

        var opaque = RefreshTokenFactory.CreateOpaque();
        var newHash = RefreshTokenFactory.Hash(opaque);
        stored.ReplacedByHash = newHash;

        _db.Set<RefreshToken>().Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TenantId = user.TenantId,
            TokenHash = newHash,
            ExpiresAt = now.AddDays(_options.RefreshTokenDays),
            CreatedAt = now,
        });

        var roles = await _userManager.GetRolesAsync(user);
        var accessToken = _tokens.GenerateAccessToken(user, roles);

        await _db.SaveChangesAsync(cancellationToken);

        await _audit.LogAsync(new AuditEvent(
            Action: "Auth.TokenRefreshed",
            EntityType: "Auth",
            EntityId: user.Id.ToString(),
            TenantId: user.TenantId,
            ActorUserId: user.Id.ToString(),
            ActorEmail: user.Email), cancellationToken);

        return Result.Success(new AuthTokensResponse(accessToken, opaque, _tokens.AccessTokenExpiry()));
    }
}

public sealed record LogoutCommand(string RefreshToken) : IRequest<Result>;

public sealed class LogoutCommandHandler : IRequestHandler<LogoutCommand, Result>
{
    private readonly MediWayDbContext _db;
    private readonly IAuditLogger _audit;

    public LogoutCommandHandler(MediWayDbContext db, IAuditLogger audit)
    {
        _db = db;
        _audit = audit;
    }

    public async Task<Result> Handle(LogoutCommand request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.RefreshToken))
        {
            return Result.Success(); // nothing to revoke
        }

        var hash = RefreshTokenFactory.Hash(request.RefreshToken);
        var stored = await _db.Set<RefreshToken>()
            .FirstOrDefaultAsync(t => t.TokenHash == hash, cancellationToken);

        if (stored is not null && !stored.IsRevoked)
        {
            stored.RevokedAt = DateTimeOffset.UtcNow;
            await _db.SaveChangesAsync(cancellationToken);

            await _audit.LogAsync(new AuditEvent(
                Action: "Auth.LoggedOut",
                EntityType: "Auth",
                EntityId: stored.UserId.ToString(),
                TenantId: stored.TenantId,
                ActorUserId: stored.UserId.ToString()), cancellationToken);
        }

        return Result.Success();
    }
}
