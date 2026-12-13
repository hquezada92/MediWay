using MediWay.Modules.Tenancy.Domain;

namespace MediWay.Modules.Tenancy.Application;

/// <summary>Outbound representation of a tenant.</summary>
public sealed record TenantResponse(
    Guid Id,
    string Name,
    string Slug,
    string Status,
    DateTimeOffset CreatedAt,
    DateTimeOffset? UpdatedAt);

/// <summary>Inbound create payload.</summary>
public sealed record CreateTenantRequest(string Name, string? Slug, string? Status);

/// <summary>Inbound update payload.</summary>
public sealed record UpdateTenantRequest(string Name, string? Slug, string? Status);

/// <summary>Hand-written mappings (no mapper library, per ADR-0004).</summary>
internal static class TenantMappings
{
    public static TenantResponse ToResponse(this Tenant tenant) => new(
        tenant.Id,
        tenant.Name,
        tenant.Slug,
        tenant.Status.ToString(),
        tenant.CreatedAt,
        tenant.UpdatedAt);

    public static Tenant ToEntity(this CreateTenantRequest request) => new()
    {
        Id = Guid.NewGuid(),
        Name = request.Name,
        Slug = Slugify(request.Slug ?? request.Name),
        Status = Enum.TryParse<TenantStatus>(request.Status, true, out var status)
            ? status
            : TenantStatus.Active,
    };

    public static void Apply(this UpdateTenantRequest request, Tenant tenant)
    {
        tenant.Name = request.Name;
        if (!string.IsNullOrWhiteSpace(request.Slug))
        {
            tenant.Slug = Slugify(request.Slug);
        }

        if (Enum.TryParse<TenantStatus>(request.Status, true, out var status))
        {
            tenant.Status = status;
        }
    }

    private static string Slugify(string input) =>
        new(input.Trim().ToLowerInvariant()
            .Select(c => char.IsLetterOrDigit(c) ? c : '-').ToArray());
}
