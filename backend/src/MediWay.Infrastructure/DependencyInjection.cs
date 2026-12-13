using MediWay.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace MediWay.Infrastructure;

/// <summary>Composition helpers for the infrastructure layer.</summary>
public static class DependencyInjection
{
    /// <summary>Registers the <see cref="MediWayDbContext"/> against PostgreSQL.</summary>
    public static IServiceCollection AddMediWayPersistence(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("MediWay")
            ?? throw new InvalidOperationException("Connection string 'MediWay' is not configured.");

        services.AddDbContext<MediWayDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsAssembly(typeof(MediWayDbContext).Assembly.FullName)));

        return services;
    }

    // NOTE: Storage (MinIO/IFileStorage), email (IEmailSender), encryption and RLS session-variable
    // setup are added in later phases (see ROADMAP.md Phase 3/6).
}
