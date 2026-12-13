using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MediWay.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddApplicationRoleAndGrants : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Defense-in-depth prerequisite: the app must NOT connect as the table owner / a
            // superuser, otherwise PostgreSQL bypasses Row-Level Security entirely. Create a
            // dedicated, least-privilege application role and grant it DML on tenant tables.
            //
            // NOTE: the password here is a DEV/CI convenience only. Production must provision
            // this role and its credential out-of-band (secrets manager) and rotate it.
            migrationBuilder.Sql("""
                DO $$
                BEGIN
                  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'mediway_app') THEN
                    CREATE ROLE mediway_app LOGIN PASSWORD 'mediway_app_dev_pwd'
                      NOSUPERUSER NOCREATEDB NOCREATEROLE;
                  END IF;
                END $$;
                """);

            migrationBuilder.Sql("""
                GRANT USAGE ON SCHEMA public TO mediway_app;
                GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO mediway_app;
                GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO mediway_app;
                """);

            // Future tables created by the migration owner are granted automatically.
            migrationBuilder.Sql("""
                ALTER DEFAULT PRIVILEGES FOR ROLE mediway IN SCHEMA public
                  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO mediway_app;
                ALTER DEFAULT PRIVILEGES FOR ROLE mediway IN SCHEMA public
                  GRANT USAGE, SELECT ON SEQUENCES TO mediway_app;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                ALTER DEFAULT PRIVILEGES FOR ROLE mediway IN SCHEMA public
                  REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM mediway_app;
                ALTER DEFAULT PRIVILEGES FOR ROLE mediway IN SCHEMA public
                  REVOKE USAGE, SELECT ON SEQUENCES FROM mediway_app;
                REVOKE ALL ON ALL TABLES IN SCHEMA public FROM mediway_app;
                REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM mediway_app;
                REVOKE USAGE ON SCHEMA public FROM mediway_app;
                DROP ROLE IF EXISTS mediway_app;
                """);
        }
    }
}
