using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MediWay.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddRowLevelSecurity : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Defense-in-depth: enforce tenant isolation at the database level, on top of EF
            // global query filters. FORCE is required because the app connects as the table owner,
            // and owners bypass RLS unless it is forced.
            //
            // Policy semantics:
            //  - app.bypass_rls = 'on'  -> application admin (cross-tenant) access
            //  - otherwise               -> only rows whose "TenantId" equals the session's app.tenant_id
            //  - if neither is set       -> NULLIF/current_setting(...,true) yield NULL => deny (no rows)
            //
            // NOTE: both the app.tenant_id and app.bypass_rls session variables are set per connection
            // by TenantConnectionInterceptor. Future tenant-owned tables must be added here (or via a
            // reusable apply_tenant_rls() helper introduced in Phase 1).
            migrationBuilder.Sql("""
                ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
                ALTER TABLE patients FORCE ROW LEVEL SECURITY;
                """);

            migrationBuilder.Sql("""
                CREATE POLICY tenant_isolation ON patients
                    USING (
                        current_setting('app.bypass_rls', true) = 'on'
                        OR "TenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                    )
                    WITH CHECK (
                        current_setting('app.bypass_rls', true) = 'on'
                        OR "TenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                    );
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DROP POLICY IF EXISTS tenant_isolation ON patients;
                ALTER TABLE patients NO FORCE ROW LEVEL SECURITY;
                ALTER TABLE patients DISABLE ROW LEVEL SECURITY;
                """);
        }
    }
}
