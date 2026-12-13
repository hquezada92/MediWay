using MediWay.Api.Composition;
using MediWay.Infrastructure.Persistence;
using MediWay.Infrastructure.Security;
using MediWay.SharedKernel.MultiTenancy;
using MediWay.SharedKernel.Security;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.Options;

namespace MediWay.Api.Persistence;

/// <summary>
/// Design-time-only factory used by <c>dotnet ef</c> to build the model and scaffold/apply migrations.
/// It is NOT used at runtime. Tenant filtering is bypassed here so migrations are unaffected by ambient
/// request state, and the real module assemblies are supplied so every entity configuration is included.
/// </summary>
public sealed class MediWayDbContextFactory : IDesignTimeDbContextFactory<MediWayDbContext>
{
    public MediWayDbContext CreateDbContext(string[] args)
    {
        var connectionString =
            Environment.GetEnvironmentVariable("MEDIWAY_DB")
            ?? "Host=localhost;Port=5432;Database=mediway;Username=mediway;Password=mediway_local_pwd";

        var options = new DbContextOptionsBuilder<MediWayDbContext>()
            .UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsAssembly(typeof(MediWayDbContext).Assembly.FullName))
            .Options;

        return new MediWayDbContext(
            options,
            new DesignTimeTenantContext(),
            new DesignTimeCurrentUser(),
            new ModuleAssemblies(),
            new EncryptionService(Options.Create(new SecurityOptions
            {
                // Design-time only; the converter is captured but never invoked while modelling.
                FieldEncryptionKey = DevFieldEncryptionKey,
            })));
    }

    private const string DevFieldEncryptionKey = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";

    private sealed class DesignTimeTenantContext : ITenantContext
    {
        public Guid? TenantId => null;

        public bool IgnoreTenantFilter => true;
    }

    private sealed class DesignTimeCurrentUser : ICurrentUser
    {
        public bool IsAuthenticated => false;

        public string? UserId => null;

        public string? UserName => null;
    }
}
