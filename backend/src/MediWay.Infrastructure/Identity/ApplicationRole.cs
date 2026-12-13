using Microsoft.AspNetCore.Identity;

namespace MediWay.Infrastructure.Identity;

/// <summary>Application role (ASP.NET Core Identity). Drives claim/role-based authorization + UI.</summary>
public class ApplicationRole : IdentityRole<Guid>
{
    public ApplicationRole()
    {
    }

    public ApplicationRole(string roleName) : base(roleName)
    {
    }

    public string? Description { get; set; }
}
