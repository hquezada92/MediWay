namespace MediWay.SharedKernel.Caching;

/// <summary>
/// Tenant-isolated cache abstraction. Tenant-scoped entries are automatically namespaced by the
/// ambient <see cref="MultiTenancy.ITenantContext"/> so one clinic can never read another's cached
/// data. Truly global metadata (e.g. notification templates) uses the explicit <c>Global</c> methods.
/// </summary>
public interface ITenantCache
{
    Task<T> GetOrCreateAsync<T>(
        string key,
        Func<CancellationToken, Task<T>> factory,
        TimeSpan? ttl = null,
        CancellationToken cancellationToken = default);

    Task<T> GetOrCreateGlobalAsync<T>(
        string key,
        Func<CancellationToken, Task<T>> factory,
        TimeSpan? ttl = null,
        CancellationToken cancellationToken = default);

    void Remove(string key);

    void RemoveGlobal(string key);
}
