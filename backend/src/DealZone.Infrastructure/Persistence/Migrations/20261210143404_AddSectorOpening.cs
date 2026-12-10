using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSectorOpening : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "DemandConfirmedAtUtc",
                table: "Rfqs",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "DemandSectorOpenedAtUtc",
                table: "Rfqs",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "SectorGateAudits",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SectorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    IsOpen = table.Column<bool>(type: "bit", nullable: false),
                    ChangedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ChangedByEmail = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: true),
                    ChangedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    CompaniesNotified = table.Column<int>(type: "int", nullable: false),
                    RfqsInvited = table.Column<int>(type: "int", nullable: false),
                    ProductsReleased = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectorGateAudits", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SectorGateAudits_MaterialCategories_SectorId",
                        column: x => x.SectorId,
                        principalTable: "MaterialCategories",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SectorOpenNotices",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SectorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CompanyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    NotifiedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectorOpenNotices", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SectorOpenNotices_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SectorOpenNotices_MaterialCategories_SectorId",
                        column: x => x.SectorId,
                        principalTable: "MaterialCategories",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_SectorGateAudits_SectorId_ChangedAtUtc",
                table: "SectorGateAudits",
                columns: new[] { "SectorId", "ChangedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_SectorOpenNotices_CompanyId",
                table: "SectorOpenNotices",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_SectorOpenNotices_SectorId_CompanyId",
                table: "SectorOpenNotices",
                columns: new[] { "SectorId", "CompanyId" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SectorGateAudits");

            migrationBuilder.DropTable(
                name: "SectorOpenNotices");

            migrationBuilder.DropColumn(
                name: "DemandConfirmedAtUtc",
                table: "Rfqs");

            migrationBuilder.DropColumn(
                name: "DemandSectorOpenedAtUtc",
                table: "Rfqs");
        }
    }
}
