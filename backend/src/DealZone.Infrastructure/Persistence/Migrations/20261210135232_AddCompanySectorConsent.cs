using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCompanySectorConsent : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "NotifyConsentAtUtc",
                table: "Companies",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "NotifyOnSectorOpen",
                table: "Companies",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<Guid>(
                name: "SectorId",
                table: "Companies",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Companies_SectorId_NotifyConsent",
                table: "Companies",
                columns: new[] { "SectorId", "NotifyConsentAtUtc" });

            migrationBuilder.AddForeignKey(
                name: "FK_Companies_MaterialCategories_SectorId",
                table: "Companies",
                column: "SectorId",
                principalTable: "MaterialCategories",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Companies_MaterialCategories_SectorId",
                table: "Companies");

            migrationBuilder.DropIndex(
                name: "IX_Companies_SectorId_NotifyConsent",
                table: "Companies");

            migrationBuilder.DropColumn(
                name: "NotifyConsentAtUtc",
                table: "Companies");

            migrationBuilder.DropColumn(
                name: "NotifyOnSectorOpen",
                table: "Companies");

            migrationBuilder.DropColumn(
                name: "SectorId",
                table: "Companies");
        }
    }
}
