using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Lingua.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class Phase13_ArcadeGames : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "DurationSeconds",
                table: "GameSessions",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "MaxCombo",
                table: "GameSessions",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "Stars",
                table: "GameSessions",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "MinStars",
                table: "ClassGameAssignments",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "TargetScore",
                table: "ClassGameAssignments",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "WordSetId",
                table: "ClassGameAssignments",
                type: "uuid",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DurationSeconds",
                table: "GameSessions");

            migrationBuilder.DropColumn(
                name: "MaxCombo",
                table: "GameSessions");

            migrationBuilder.DropColumn(
                name: "Stars",
                table: "GameSessions");

            migrationBuilder.DropColumn(
                name: "MinStars",
                table: "ClassGameAssignments");

            migrationBuilder.DropColumn(
                name: "TargetScore",
                table: "ClassGameAssignments");

            migrationBuilder.DropColumn(
                name: "WordSetId",
                table: "ClassGameAssignments");
        }
    }
}
