using MediWay.Infrastructure.Persistence;
using MediWay.Infrastructure.Security;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace MediWay.Infrastructure;

/// <summary>Composition helpers for the infrastructure layer.</summary>
public static class DependencyInjection
{
    /// <summary>Registers the <see cref="MediWayDbContext"/> against PostgreSQL, with the tenant RLS interceptor.</summary>
    public static IServiceCollection AddMediWayPersistence(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("MediWay")
            ?? throw new InvalidOperationException("Connection string 'MediWay' is not configured.");

        // Field-level (PII) encryption.
        services.Configure<SecurityOptions>(configuration.GetSection(SecurityOptions.SectionName));
        services.AddSingleton<IEncryptionService, EncryptionService>();

        // Singleton is safe: it reads the ambient tenant from the singleton ITenantContext
        // (which itself reads IHttpContextAccessor's AsyncLocal per request).
        services.AddSingleton<TenantConnectionInterceptor>();

        services.AddDbContext<MediWayDbContext>((sp, options) =>
        {
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsAssembly(typeof(MediWayDbContext).Assembly.FullName));

            options.AddInterceptors(sp.GetRequiredService<TenantConnectionInterceptor>());
        });

        return services;
    }

    // NOTE: Storage (MinIO/IFileStorage) and email (IEmailSender) are added in later
    // phases (see ROADMAP.md Phase 3/6).
}
