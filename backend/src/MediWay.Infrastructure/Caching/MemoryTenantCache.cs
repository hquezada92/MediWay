using MediWay.SharedKernel.Caching;
using MediWay.SharedKernel.MultiTenancy;
using Microsoft.Extensions.Caching.Memory;

namespace MediWay.Infrastructure.Caching;

/// <summary>
/// In-memory <see cref="ITenantCache"/> backed by native <see cref="IMemoryCache"/>.
/// Every tenant-scoped key is prefixed with the active tenant GUID (<c>t:{tenantId:N}:{key}</c>)
/// and bypasses caching when no tenant scope is present (fail-closed against cross-tenant leaks).
/// </summary>
public sealed class MemoryTenantCache : ITenantCache
{
    private static readonly TimeSpan DefaultTtl = TimeSpan.FromMinutes(5);

    private readonly IMemoryCache _cache;
    private readonly ITenantContext _tenantContext;

    public MemoryTenantCache(IMemoryCache cache, ITenantContext tenantContext)
    {
        _cache = cache;
        _tenantContext = tenantContext;
    }

    public async Task<T> GetOrCreateAsync<T>(
        string key,
        Func<CancellationToken, Task<T>> factory,
        TimeSpan? ttl = null,
        CancellationToken cancellationToken = default)
    {
        var scopedKey = TryBuildTenantKey(key);
        if (scopedKey is null)
        {
            // Fail-closed: never cache tenant-scoped data without a resolved tenant context.
            return await factory(cancellationToken);
        }

        if (_cache.TryGetValue(scopedKey, out T? existing) && existing is not null)
        {
            return existing;
        }

        var value = await factory(cancellationToken);
        _cache.Set(scopedKey, value, ttl ?? DefaultTtl);
        return value;
    }

    public async Task<T> GetOrCreateGlobalAsync<T>(
        string key,
        Func<CancellationToken, Task<T>> factory,
        TimeSpan? ttl = null,
        CancellationToken cancellationToken = default)
    {
        var globalKey = BuildGlobalKey(key);
        if (_cache.TryGetValue(globalKey, out T? existing) && existing is not null)
        {
            return existing;
        }

        var value = await factory(cancellationToken);
        _cache.Set(globalKey, value, ttl ?? DefaultTtl);
        return value;
    }

    public void Remove(string key)
    {
        var scopedKey = TryBuildTenantKey(key);
        if (scopedKey is not null)
        {
            _cache.Remove(scopedKey);
        }
    }

    public void RemoveGlobal(string key) => _cache.Remove(BuildGlobalKey(key));

    private string? TryBuildTenantKey(string key)
    {
        if (_tenantContext.TenantId is { } tid && tid != Guid.Empty)
        {
            return $"t:{tid:N}:{key}";
        }

        return _tenantContext.IgnoreTenantFilter ? $"t:platform:{key}" : null;
    }

    private static string BuildGlobalKey(string key) => $"g:{key}";
}
