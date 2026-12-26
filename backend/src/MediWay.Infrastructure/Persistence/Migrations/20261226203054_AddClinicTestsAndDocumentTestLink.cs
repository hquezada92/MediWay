using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MediWay.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddClinicTestsAndDocumentTestLink : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "AppointmentTestId",
                table: "documents",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "clinic_tests",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Category = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    DefaultNotes = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    CreatedBy = table.Column<string>(type: "text", nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    UpdatedBy = table.Column<string>(type: "text", nullable: true),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    IsDeleted = table.Column<bool>(type: "boolean", nullable: false),
                    DeletedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_clinic_tests", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_documents_TenantId_AppointmentTestId",
                table: "documents",
                columns: new[] { "TenantId", "AppointmentTestId" });

            migrationBuilder.CreateIndex(
                name: "IX_clinic_tests_TenantId_IsActive_Name",
                table: "clinic_tests",
                columns: new[] { "TenantId", "IsActive", "Name" });

            migrationBuilder.CreateIndex(
                name: "IX_clinic_tests_TenantId_Name",
                table: "clinic_tests",
                columns: new[] { "TenantId", "Name" });

            // Row-Level Security for clinic_tests (default-deny tenant isolation).
            migrationBuilder.Sql("""
                ALTER TABLE clinic_tests ENABLE ROW LEVEL SECURITY;
                ALTER TABLE clinic_tests FORCE ROW LEVEL SECURITY;
                DROP POLICY IF EXISTS tenant_isolation ON clinic_tests;
                CREATE POLICY tenant_isolation ON clinic_tests
                  USING (current_setting('app.bypass_rls', true) = 'on'
                    OR "TenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
                  WITH CHECK (current_setting('app.bypass_rls', true) = 'on'
                    OR "TenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DROP POLICY IF EXISTS tenant_isolation ON clinic_tests;
                ALTER TABLE clinic_tests NO FORCE ROW LEVEL SECURITY;
                ALTER TABLE clinic_tests DISABLE ROW LEVEL SECURITY;
                """);

            migrationBuilder.DropTable(
                name: "clinic_tests");

            migrationBuilder.DropIndex(
                name: "IX_documents_TenantId_AppointmentTestId",
                table: "documents");

            migrationBuilder.DropColumn(
                name: "AppointmentTestId",
                table: "documents");
        }
    }
}
