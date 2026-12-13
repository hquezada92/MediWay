namespace MediWay.Modules.Identity;

/// <summary>
/// Identity module marker: authentication (login/refresh/logout), JWT issuance, and
/// admin-driven user/role management (doctors + sub-accounts). Persistence entities
/// (<c>ApplicationUser</c>/<c>ApplicationRole</c>) live in Infrastructure (see ADR notes).
/// </summary>
public static class IdentityModule
{
    public const string Name = "Identity";
}
