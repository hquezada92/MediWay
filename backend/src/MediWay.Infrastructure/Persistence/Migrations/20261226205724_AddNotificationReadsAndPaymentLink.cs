using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MediWay.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddNotificationReadsAndPaymentLink : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "PaymentId",
                table: "notifications",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "notification_reads",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    NotificationId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    ReadAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_notification_reads", x => x.Id);
                    table.ForeignKey(
                        name: "FK_notification_reads_notifications_NotificationId",
                        column: x => x.NotificationId,
                        principalTable: "notifications",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_notifications_TenantId_PaymentId",
                table: "notifications",
                columns: new[] { "TenantId", "PaymentId" });

            migrationBuilder.CreateIndex(
                name: "IX_notification_reads_NotificationId",
                table: "notification_reads",
                column: "NotificationId");

            migrationBuilder.CreateIndex(
                name: "IX_notification_reads_TenantId_NotificationId_UserId",
                table: "notification_reads",
                columns: new[] { "TenantId", "NotificationId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_notification_reads_TenantId_UserId_ReadAt",
                table: "notification_reads",
                columns: new[] { "TenantId", "UserId", "ReadAt" });

            // Row-Level Security for notification_reads (default-deny tenant isolation).
            migrationBuilder.Sql("""
                ALTER TABLE notification_reads ENABLE ROW LEVEL SECURITY;
                ALTER TABLE notification_reads FORCE ROW LEVEL SECURITY;
                DROP POLICY IF EXISTS tenant_isolation ON notification_reads;
                CREATE POLICY tenant_isolation ON notification_reads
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
                DROP POLICY IF EXISTS tenant_isolation ON notification_reads;
                ALTER TABLE notification_reads NO FORCE ROW LEVEL SECURITY;
                ALTER TABLE notification_reads DISABLE ROW LEVEL SECURITY;
                """);

            migrationBuilder.DropTable(
                name: "notification_reads");

            migrationBuilder.DropIndex(
                name: "IX_notifications_TenantId_PaymentId",
                table: "notifications");

            migrationBuilder.DropColumn(
                name: "PaymentId",
                table: "notifications");
        }
    }
}
