using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Lingua.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class Phase14_PolishAndTransfer : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ClassStudents_ClassId_StudentId",
                table: "ClassStudents");

            migrationBuilder.AddColumn<bool>(
                name: "MustChangePassword",
                table: "Users",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "PaymentReminderDaysBefore",
                table: "TenantNotificationSettings",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "QuietHoursEnd",
                table: "TenantNotificationSettings",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "QuietHoursStart",
                table: "TenantNotificationSettings",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<bool>(
                name: "StripTurkishChars",
                table: "TenantNotificationSettings",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "EnrolledAtUtc",
                table: "ClassStudents",
                type: "timestamp with time zone",
                nullable: false,
                defaultValue: new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified));

            migrationBuilder.AddColumn<bool>(
                name: "IsActive",
                table: "ClassStudents",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "LeftAtUtc",
                table: "ClassStudents",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Status",
                table: "ClassStudents",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "TransferReason",
                table: "ClassStudents",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "TransferredToClassId",
                table: "ClassStudents",
                type: "uuid",
                nullable: true);

            // Backfill existing rows so active students and notification defaults stay intact.
            migrationBuilder.Sql("""
                UPDATE "ClassStudents"
                SET "IsActive" = TRUE,
                    "Status" = 'Active',
                    "EnrolledAtUtc" = "CreatedAtUtc"
                WHERE "Status" = '';
                UPDATE "TenantNotificationSettings"
                SET "QuietHoursStart" = '09:00',
                    "QuietHoursEnd" = '21:00',
                    "PaymentReminderDaysBefore" = 3
                WHERE "QuietHoursStart" = '';
                """);

            migrationBuilder.CreateIndex(
                name: "IX_ClassStudents_ClassId_StudentId",
                table: "ClassStudents",
                columns: new[] { "ClassId", "StudentId" },
                unique: true,
                filter: "\"IsActive\" = true");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ClassStudents_ClassId_StudentId",
                table: "ClassStudents");

            migrationBuilder.DropColumn(
                name: "MustChangePassword",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "PaymentReminderDaysBefore",
                table: "TenantNotificationSettings");

            migrationBuilder.DropColumn(
                name: "QuietHoursEnd",
                table: "TenantNotificationSettings");

            migrationBuilder.DropColumn(
                name: "QuietHoursStart",
                table: "TenantNotificationSettings");

            migrationBuilder.DropColumn(
                name: "StripTurkishChars",
                table: "TenantNotificationSettings");

            migrationBuilder.DropColumn(
                name: "EnrolledAtUtc",
                table: "ClassStudents");

            migrationBuilder.DropColumn(
                name: "IsActive",
                table: "ClassStudents");

            migrationBuilder.DropColumn(
                name: "LeftAtUtc",
                table: "ClassStudents");

            migrationBuilder.DropColumn(
                name: "Status",
                table: "ClassStudents");

            migrationBuilder.DropColumn(
                name: "TransferReason",
                table: "ClassStudents");

            migrationBuilder.DropColumn(
                name: "TransferredToClassId",
                table: "ClassStudents");

            migrationBuilder.CreateIndex(
                name: "IX_ClassStudents_ClassId_StudentId",
                table: "ClassStudents",
                columns: new[] { "ClassId", "StudentId" },
                unique: true);
        }
    }
}
