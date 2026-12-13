using System.Data.Common;
using MediWay.SharedKernel.MultiTenancy;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace MediWay.Infrastructure.Persistence;

/// <summary>
/// Sets the PostgreSQL session variables <c>app.tenant_id</c> and <c>app.bypass_rls</c> every time a
/// connection is opened, so Row-Level Security policies can enforce tenant isolation at the database
/// level (defense-in-depth on top of EF global query filters).
/// </summary>
/// <remarks>
/// Because Npgsql pools physical connections, we always (re)set the values on open — this overwrites
/// any stale value left by a previous logical use of the pooled connection, preventing tenant leakage.
/// </remarks>
public sealed class TenantConnectionInterceptor : DbConnectionInterceptor
{
    private const string SetCommandText =
        "SELECT set_config('app.bypass_rls', @bypass, false), set_config('app.tenant_id', @tenant, false);";

    private static readonly Guid NilGuid = Guid.Empty;

    private readonly ITenantContext _tenantContext;

    public TenantConnectionInterceptor(ITenantContext tenantContext) => _tenantContext = tenantContext;

    public override void ConnectionOpened(DbConnection connection, ConnectionEndEventData eventData) =>
        Configure(connection);

    public override async Task ConnectionOpenedAsync(
        DbConnection connection,
        ConnectionEndEventData eventData,
        CancellationToken cancellationToken = default) =>
        await ConfigureAsync(connection, cancellationToken).ConfigureAwait(false);

    private void Configure(DbConnection connection)
    {
        using var command = CreateCommand(connection);
        command.ExecuteNonQuery();
    }

    private async Task ConfigureAsync(DbConnection connection, CancellationToken cancellationToken)
    {
        await using var command = CreateCommand(connection);
        await command.ExecuteNonQueryAsync(cancellationToken).ConfigureAwait(false);
    }

    private DbCommand CreateCommand(DbConnection connection)
    {
        var command = connection.CreateCommand();
        command.CommandText = SetCommandText;

        var bypass = command.CreateParameter();
        bypass.ParameterName = "@bypass";
        bypass.Value = _tenantContext.IgnoreTenantFilter ? "on" : "off";

        var tenant = command.CreateParameter();
        tenant.ParameterName = "@tenant";
        tenant.Value = (_tenantContext.TenantId ?? NilGuid).ToString();

        command.Parameters.Add(bypass);
        command.Parameters.Add(tenant);

        return command;
    }
}
