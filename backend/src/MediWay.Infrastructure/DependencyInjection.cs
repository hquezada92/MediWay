using MediWay.Infrastructure.Audit;
using MediWay.Infrastructure.Caching;
using MediWay.Infrastructure.Events;
using MediWay.Infrastructure.Mail;
using MediWay.Infrastructure.Persistence;
using MediWay.Infrastructure.Security;
using MediWay.Infrastructure.Storage;
using MediWay.SharedKernel.Audit;
using MediWay.SharedKernel.Caching;
using MediWay.SharedKernel.Domain;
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

        // Object storage (S3-compatible; dev = LocalStack) + malware-scan hook.
        services.Configure<FileStorageOptions>(configuration.GetSection(FileStorageOptions.SectionName));
        services.AddSingleton<IFileStorage, S3FileStorage>();
        services.AddSingleton<IVirusScanner, NoOpVirusScanner>();

        // Email delivery (dev = Mailpit SMTP sink).
        services.Configure<Mail.EmailOptions>(configuration.GetSection(Mail.EmailOptions.SectionName));
        services.AddSingleton<IEmailSender, SmtpEmailSender>();

        // Singleton is safe: it reads the ambient tenant from the singleton ITenantContext
        // (which itself reads IHttpContextAccessor's AsyncLocal per request).
        services.AddSingleton<TenantConnectionInterceptor>();

        services.AddDbContext<MediWayDbContext>((sp, options) =>
        {
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsAssembly(typeof(MediWayDbContext).Assembly.FullName));

            options.AddInterceptors(sp.GetRequiredService<TenantConnectionInterceptor>());
        });

        // Tenant-safe caching (native IMemoryCache; swappable to Redis/HybridCache later).
        services.AddMemoryCache();
        services.AddSingleton<ITenantCache, MemoryTenantCache>();

        // Audit logging + opt-in retention pruning.
        services.Configure<AuditRetentionOptions>(configuration.GetSection(AuditRetentionOptions.SectionName));
        services.AddScoped<IAuditLogger, AuditLogger>();
        services.AddHostedService<AuditRetentionWorker>();

        return services;
    }

    // NOTE: Storage (MinIO/IFileStorage) and email (IEmailSender) are added in later
    // phases (see ROADMAP.md Phase 3/6).
}
