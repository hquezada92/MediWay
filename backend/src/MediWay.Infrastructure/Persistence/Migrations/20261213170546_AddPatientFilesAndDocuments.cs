using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MediWay.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPatientFilesAndDocuments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "patient_files",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    PatientId = table.Column<Guid>(type: "uuid", nullable: false),
                    Title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Description = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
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
                    table.PrimaryKey("PK_patient_files", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "documents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    PatientFileId = table.Column<Guid>(type: "uuid", nullable: false),
                    FileName = table.Column<string>(type: "character varying(260)", maxLength: 260, nullable: false),
                    ContentType = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    SizeBytes = table.Column<long>(type: "bigint", nullable: false),
                    StorageKey = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    StorageBucket = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    Sha256Hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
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
                    table.PrimaryKey("PK_documents", x => x.Id);
                    table.ForeignKey(
                        name: "FK_documents_patient_files_PatientFileId",
                        column: x => x.PatientFileId,
                        principalTable: "patient_files",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_documents_PatientFileId",
                table: "documents",
                column: "PatientFileId");

            migrationBuilder.CreateIndex(
                name: "IX_documents_TenantId_PatientFileId",
                table: "documents",
                columns: new[] { "TenantId", "PatientFileId" });

            migrationBuilder.CreateIndex(
                name: "IX_patient_files_TenantId_PatientId",
                table: "patient_files",
                columns: new[] { "TenantId", "PatientId" });

            // Row-Level Security for the new tenant-owned tables (same default-deny pattern as patients).
            migrationBuilder.Sql("""
                ALTER TABLE patient_files ENABLE ROW LEVEL SECURITY;
                ALTER TABLE patient_files FORCE ROW LEVEL SECURITY;
                CREATE POLICY tenant_isolation ON patient_files
                    USING (
                        current_setting('app.bypass_rls', true) = 'on'
                        OR "TenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                    )
                    WITH CHECK (
                        current_setting('app.bypass_rls', true) = 'on'
                        OR "TenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                    );

                ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
                ALTER TABLE documents FORCE ROW LEVEL SECURITY;
                CREATE POLICY tenant_isolation ON documents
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
                DROP POLICY IF EXISTS tenant_isolation ON documents;
                ALTER TABLE documents NO FORCE ROW LEVEL SECURITY;
                ALTER TABLE documents DISABLE ROW LEVEL SECURITY;
                DROP POLICY IF EXISTS tenant_isolation ON patient_files;
                ALTER TABLE patient_files NO FORCE ROW LEVEL SECURITY;
                ALTER TABLE patient_files DISABLE ROW LEVEL SECURITY;
                """);

            migrationBuilder.DropTable(
                name: "documents");

            migrationBuilder.DropTable(
                name: "patient_files");
        }
    }
}
