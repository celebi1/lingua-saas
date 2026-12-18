using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Lingua.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class Phase11_WordSetsAuthAndSchedule : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "WordSetId",
                table: "VocabularyItems",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SourceType",
                table: "LiveArenaSessions",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<Guid>(
                name: "WordSetId",
                table: "LiveArenaSessions",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "PasswordResetCodes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: true),
                    CodeHash = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                    PlainCodeForDirector = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: true),
                    EmailSent = table.Column<bool>(type: "boolean", nullable: false),
                    ExpiresAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UsedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PasswordResetCodes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PasswordResetCodes_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "WordSets",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: false),
                    Description = table.Column<string>(type: "text", nullable: true),
                    Language = table.Column<string>(type: "character varying(2)", maxLength: 2, nullable: false),
                    Level = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    UnitNo = table.Column<int>(type: "integer", nullable: false),
                    CreatedBy = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WordSets", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_VocabularyItems_WordSetId",
                table: "VocabularyItems",
                column: "WordSetId");

            migrationBuilder.CreateIndex(
                name: "IX_PasswordResetCodes_UserId_CodeHash",
                table: "PasswordResetCodes",
                columns: new[] { "UserId", "CodeHash" });

            migrationBuilder.CreateIndex(
                name: "IX_WordSets_TenantId",
                table: "WordSets",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_WordSets_TenantId_Language",
                table: "WordSets",
                columns: new[] { "TenantId", "Language" });

            migrationBuilder.AddForeignKey(
                name: "FK_VocabularyItems_WordSets_WordSetId",
                table: "VocabularyItems",
                column: "WordSetId",
                principalTable: "WordSets",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_VocabularyItems_WordSets_WordSetId",
                table: "VocabularyItems");

            migrationBuilder.DropTable(
                name: "PasswordResetCodes");

            migrationBuilder.DropTable(
                name: "WordSets");

            migrationBuilder.DropIndex(
                name: "IX_VocabularyItems_WordSetId",
                table: "VocabularyItems");

            migrationBuilder.DropColumn(
                name: "WordSetId",
                table: "VocabularyItems");

            migrationBuilder.DropColumn(
                name: "SourceType",
                table: "LiveArenaSessions");

            migrationBuilder.DropColumn(
                name: "WordSetId",
                table: "LiveArenaSessions");
        }
    }
}
