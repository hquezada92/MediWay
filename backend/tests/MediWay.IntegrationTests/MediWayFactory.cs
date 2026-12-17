using MediWay.Api.Composition;
using MediWay.Infrastructure.Mail;
using MediWay.Infrastructure.Persistence;
using MediWay.Infrastructure.Security;
using MediWay.Infrastructure.Storage;
using MediWay.SharedKernel.MultiTenancy;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;
using Testcontainers.PostgreSql;

namespace MediWay.IntegrationTests;

/// <summary>
/// Boots the real API (Program) against a throwaway PostgreSQL Testcontainer, in Development so the
/// idempotent seeder provisions roles + two demo tenants (doctors + patients) for isolation tests.
/// Email and object storage are replaced with in-memory stubs (no Mailpit/LocalStack needed).
/// </summary>
public sealed class MediWayFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    // base64 of bytes 0..31 (32 bytes) — test-only.
    private const string TestFieldKey = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
    private const string TestJwtKey = "integration-test-signing-key-0123456789abcdef";

    // Match the dev/CI owner role name so migrations that reference it (default privileges,
    // app-role grants) apply cleanly against the throwaway container.
    private readonly PostgreSqlContainer _db = new PostgreSqlBuilder("postgres:16-alpine")
        .WithUsername("mediway")
        .WithPassword("mediway_local_pwd")
        .WithDatabase("mediway")
        .Build();

    public CapturingEmailSender Email { get; } = new();

    public InMemoryFileStorage Storage { get; } = new();

    public string ConnectionString => _db.GetConnectionString();

    public async Task InitializeAsync()
    {
        await _db.StartAsync();

        // Apply EF migrations to the fresh container (the app does not auto-migrate).
        var options = new DbContextOptionsBuilder<MediWayDbContext>()
            .UseNpgsql(_db.GetConnectionString())
            .Options;

        await using var db = new MediWayDbContext(
            options,
            new StubTenantContext(),
            new StubCurrentUser(),
            new ModuleAssemblies(),
            new EncryptionService(Options.Create(new SecurityOptions { FieldEncryptionKey = TestFieldKey })));

        await db.Database.MigrateAsync();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("ConnectionStrings:MediWay", _db.GetConnectionString());
        builder.UseSetting("Jwt:Key", TestJwtKey);
        builder.UseSetting("Security:FieldEncryptionKey", TestFieldKey);

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<IEmailSender>();
            services.AddSingleton<IEmailSender>(Email);

            services.RemoveAll<IFileStorage>();
            services.AddSingleton<IFileStorage>(Storage);
        });
    }

    async Task IAsyncLifetime.DisposeAsync() => await _db.DisposeAsync();

    public sealed class CapturingEmailSender : IEmailSender
    {
        public List<(string To, string Subject, string Body)> Sent { get; } = [];

        public Task SendAsync(string to, string subject, string body, CancellationToken cancellationToken = default)
        {
            lock (Sent)
            {
                Sent.Add((to, subject, body));
            }

            return Task.CompletedTask;
        }
    }

    public sealed class InMemoryFileStorage : IFileStorage
    {
        private readonly Dictionary<string, byte[]> _store = [];

        public IReadOnlyDictionary<string, byte[]> StoredObjects => _store;

        public Task EnsureBucketAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;

        public async Task PutAsync(string key, Stream encryptedContent, string contentType, CancellationToken cancellationToken = default)
        {
            using var ms = new MemoryStream();
            await encryptedContent.CopyToAsync(ms, cancellationToken);
            _store[key] = ms.ToArray();
        }

        public Task<Stream> GetAsync(string key, CancellationToken cancellationToken = default) =>
            Task.FromResult<Stream>(new MemoryStream(_store[key]));

        public Task DeleteAsync(string key, CancellationToken cancellationToken = default)
        {
            _store.Remove(key);
            return Task.CompletedTask;
        }
    }

    private sealed class StubTenantContext : ITenantContext
    {
        public Guid? TenantId => null;

        public bool IgnoreTenantFilter => true;
    }

    private sealed class StubCurrentUser : ICurrentUser
    {
        public bool IsAuthenticated => false;

        public string? UserId => null;

        public string? UserName => null;
    }
}
