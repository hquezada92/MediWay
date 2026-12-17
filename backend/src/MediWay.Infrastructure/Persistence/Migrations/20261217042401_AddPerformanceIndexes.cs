using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MediWay.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPerformanceIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_refresh_tokens_ExpiresAt",
                table: "refresh_tokens",
                column: "ExpiresAt");

            migrationBuilder.CreateIndex(
                name: "IX_payments_TenantId_AppointmentId",
                table: "payments",
                columns: new[] { "TenantId", "AppointmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_payments_TenantId_CreatedAt",
                table: "payments",
                columns: new[] { "TenantId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_patients_TenantId_CreatedAt",
                table: "patients",
                columns: new[] { "TenantId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_notifications_TenantId_CreatedAt",
                table: "notifications",
                columns: new[] { "TenantId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_AspNetUsers_TenantId_Email",
                table: "AspNetUsers",
                columns: new[] { "TenantId", "Email" });

            migrationBuilder.CreateIndex(
                name: "IX_appointments_Status_ScheduledAt",
                table: "appointments",
                columns: new[] { "Status", "ScheduledAt" });

            migrationBuilder.CreateIndex(
                name: "IX_appointments_TenantId_ScheduledAt",
                table: "appointments",
                columns: new[] { "TenantId", "ScheduledAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_refresh_tokens_ExpiresAt",
                table: "refresh_tokens");

            migrationBuilder.DropIndex(
                name: "IX_payments_TenantId_AppointmentId",
                table: "payments");

            migrationBuilder.DropIndex(
                name: "IX_payments_TenantId_CreatedAt",
                table: "payments");

            migrationBuilder.DropIndex(
                name: "IX_patients_TenantId_CreatedAt",
                table: "patients");

            migrationBuilder.DropIndex(
                name: "IX_notifications_TenantId_CreatedAt",
                table: "notifications");

            migrationBuilder.DropIndex(
                name: "IX_AspNetUsers_TenantId_Email",
                table: "AspNetUsers");

            migrationBuilder.DropIndex(
                name: "IX_appointments_Status_ScheduledAt",
                table: "appointments");

            migrationBuilder.DropIndex(
                name: "IX_appointments_TenantId_ScheduledAt",
                table: "appointments");
        }
    }
}
