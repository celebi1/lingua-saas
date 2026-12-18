using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Lingua.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class Phase15_PersonalizedArcadeAnd4Games : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "StudentLanguageProfiles",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    StudentId = table.Column<Guid>(type: "uuid", nullable: false),
                    LanguageCode = table.Column<string>(type: "character varying(2)", maxLength: 2, nullable: false),
                    CurrentLevel = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    PreferredDifficulty = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    PlacementCompletedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    UpdatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_StudentLanguageProfiles", x => x.Id);
                    table.ForeignKey(
                        name: "FK_StudentLanguageProfiles_Users_StudentId",
                        column: x => x.StudentId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_StudentLanguageProfiles_StudentId_LanguageCode",
                table: "StudentLanguageProfiles",
                columns: new[] { "StudentId", "LanguageCode" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_StudentLanguageProfiles_TenantId",
                table: "StudentLanguageProfiles",
                column: "TenantId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "StudentLanguageProfiles");
        }
    }
}
