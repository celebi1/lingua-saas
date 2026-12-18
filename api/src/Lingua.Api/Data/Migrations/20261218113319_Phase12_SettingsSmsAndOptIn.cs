using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Lingua.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class Phase12_SettingsSmsAndOptIn : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "EmailOptIn",
                table: "Users",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "PushOptIn",
                table: "Users",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "SmsConsentUpdatedAtUtc",
                table: "Users",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "SmsOptIn",
                table: "Users",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "Code",
                table: "Levels",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<bool>(
                name: "IsActive",
                table: "Levels",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "IsActive",
                table: "Languages",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "SortOrder",
                table: "Languages",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateTable(
                name: "SmsLogs",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: true),
                    PhoneNumber = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    EventType = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    MessageBody = table.Column<string>(type: "text", nullable: false),
                    Status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    ProviderResponse = table.Column<string>(type: "text", nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SmsLogs", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "TenantNotificationSettings",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    SmsProvider = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    SmsUsername = table.Column<string>(type: "text", nullable: true),
                    SmsPasswordEncrypted = table.Column<string>(type: "text", nullable: true),
                    SmsSenderHeader = table.Column<string>(type: "text", nullable: true),
                    SmsEnabled = table.Column<bool>(type: "boolean", nullable: false),
                    AutoSmsOnAbsence = table.Column<bool>(type: "boolean", nullable: false),
                    AutoSmsOnPaymentDue = table.Column<bool>(type: "boolean", nullable: false),
                    AutoSmsOnExamResult = table.Column<bool>(type: "boolean", nullable: false),
                    AutoSmsOnMakeupLesson = table.Column<bool>(type: "boolean", nullable: false),
                    TemplateAbsence = table.Column<string>(type: "text", nullable: false),
                    TemplatePayment = table.Column<string>(type: "text", nullable: false),
                    TemplateExam = table.Column<string>(type: "text", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TenantNotificationSettings", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_SmsLogs_TenantId",
                table: "SmsLogs",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_SmsLogs_TenantId_CreatedAtUtc",
                table: "SmsLogs",
                columns: new[] { "TenantId", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_TenantNotificationSettings_TenantId",
                table: "TenantNotificationSettings",
                column: "TenantId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SmsLogs");

            migrationBuilder.DropTable(
                name: "TenantNotificationSettings");

            migrationBuilder.DropColumn(
                name: "EmailOptIn",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "PushOptIn",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "SmsConsentUpdatedAtUtc",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "SmsOptIn",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "Code",
                table: "Levels");

            migrationBuilder.DropColumn(
                name: "IsActive",
                table: "Levels");

            migrationBuilder.DropColumn(
                name: "IsActive",
                table: "Languages");

            migrationBuilder.DropColumn(
                name: "SortOrder",
                table: "Languages");
        }
    }
}
