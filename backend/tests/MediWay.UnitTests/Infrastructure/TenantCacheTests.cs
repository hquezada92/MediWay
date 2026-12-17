using MediWay.Infrastructure.Caching;
using MediWay.SharedKernel.MultiTenancy;
using Microsoft.Extensions.Caching.Memory;
using Shouldly;

namespace MediWay.UnitTests.Infrastructure;

public class TenantCacheTests
{
    private sealed class MutableTenantContext : ITenantContext
    {
        public Guid? TenantId { get; set; }

        public bool IgnoreTenantFilter { get; set; }
    }

    [Fact]
    public async Task TenantScoped_Cache_Strictly_Isolates_Tenants()
    {
        using var memory = new MemoryCache(new MemoryCacheOptions());
        var ctx = new MutableTenantContext();
        var cache = new MemoryTenantCache(memory, ctx);

        var tenantA = Guid.NewGuid();
        var tenantB = Guid.NewGuid();

        var callsA = 0;
        var callsB = 0;

        ctx.TenantId = tenantA;
        var a1 = await cache.GetOrCreateAsync("summary", _ => Task.FromResult($"A-{++callsA}"));
        var a2 = await cache.GetOrCreateAsync("summary", _ => Task.FromResult($"A-{++callsA}"));

        ctx.TenantId = tenantB;
        var b1 = await cache.GetOrCreateAsync("summary", _ => Task.FromResult($"B-{++callsB}"));

        a1.ShouldBe("A-1");
        a2.ShouldBe("A-1"); // served from tenant A's cache
        callsA.ShouldBe(1);

        b1.ShouldBe("B-1"); // never saw tenant A's entry
        callsB.ShouldBe(1);

        // Removing key under tenant B must not evict tenant A
        cache.Remove("summary");
        ctx.TenantId = tenantA;
        var a3 = await cache.GetOrCreateAsync("summary", _ => Task.FromResult($"A-{++callsA}"));
        a3.ShouldBe("A-1");
        callsA.ShouldBe(1);
    }

    [Fact]
    public async Task TenantScoped_Cache_Fails_Closed_Without_Tenant_Context()
    {
        using var memory = new MemoryCache(new MemoryCacheOptions());
        var ctx = new MutableTenantContext { TenantId = null, IgnoreTenantFilter = false };
        var cache = new MemoryTenantCache(memory, ctx);

        var calls = 0;
        var first = await cache.GetOrCreateAsync("secret", _ => Task.FromResult(++calls));
        var second = await cache.GetOrCreateAsync("secret", _ => Task.FromResult(++calls));

        first.ShouldBe(1);
        second.ShouldBe(2); // bypassed cache rather than storing under an ambiguous key
    }

    [Fact]
    public async Task Global_Cache_Caches_And_Invalidates_Cleanly()
    {
        using var memory = new MemoryCache(new MemoryCacheOptions());
        var ctx = new MutableTenantContext();
        var cache = new MemoryTenantCache(memory, ctx);

        var calls = 0;
        var v1 = await cache.GetOrCreateGlobalAsync("templates", _ => Task.FromResult($"v{++calls}"));
        var v2 = await cache.GetOrCreateGlobalAsync("templates", _ => Task.FromResult($"v{++calls}"));
        v1.ShouldBe("v1");
        v2.ShouldBe("v1");

        cache.RemoveGlobal("templates");
        var v3 = await cache.GetOrCreateGlobalAsync("templates", _ => Task.FromResult($"v{++calls}"));
        v3.ShouldBe("v2");
    }
}
