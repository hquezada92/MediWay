namespace MediWay.SharedKernel.Security;

/// <summary>Ambient authenticated-user info for the current request (used for audit fields &amp; role checks).</summary>
public interface ICurrentUser
{
    bool IsAuthenticated { get; }

    string? UserId { get; }

    string? UserName { get; }

    bool IsInRole(string role) => false;
}
