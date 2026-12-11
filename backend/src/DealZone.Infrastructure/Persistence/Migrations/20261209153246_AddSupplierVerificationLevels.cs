using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSupplierVerificationLevels : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_CompanyContactDetails_CommercialRegistrationNumber",
                table: "CompanyContactDetails");

            migrationBuilder.AddColumn<int>(
                name: "Level",
                table: "VerificationDecisions",
                type: "int",
                nullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "CommercialRegistrationNumber",
                table: "CompanyContactDetails",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(50)",
                oldMaxLength: 50);

            migrationBuilder.AddColumn<int>(
                name: "EstablishedYear",
                table: "Companies",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IssuesInvoices",
                table: "Companies",
                type: "bit",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "MinimumOrder",
                table: "Companies",
                type: "nvarchar(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "VerificationLevel",
                table: "Companies",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateTable(
                name: "SupplierFieldVisits",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CompanyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Status = table.Column<int>(type: "int", nullable: false),
                    StartedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    StartedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CompletedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    CompletedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PhotoStorageKey = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    PhotoContentType = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    Latitude = table.Column<decimal>(type: "decimal(9,6)", precision: 9, scale: 6, nullable: true),
                    Longitude = table.Column<decimal>(type: "decimal(9,6)", precision: 9, scale: 6, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SupplierFieldVisits", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SupplierFieldVisits_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "SupplierFieldVisitChecks",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    VisitId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Point = table.Column<int>(type: "int", nullable: false),
                    Passed = table.Column<bool>(type: "bit", nullable: false),
                    Value = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    CheckedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    CheckedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CheckedByName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SupplierFieldVisitChecks", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SupplierFieldVisitChecks_SupplierFieldVisits_VisitId",
                        column: x => x.VisitId,
                        principalTable: "SupplierFieldVisits",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_SupplierFieldVisitChecks_Users_CheckedByUserId",
                        column: x => x.CheckedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CompanyContactDetails_CommercialRegistrationNumber",
                table: "CompanyContactDetails",
                column: "CommercialRegistrationNumber",
                unique: true,
                filter: "[CommercialRegistrationNumber] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_SupplierFieldVisitChecks_CheckedByUserId",
                table: "SupplierFieldVisitChecks",
                column: "CheckedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_SupplierFieldVisitChecks_VisitId_Point",
                table: "SupplierFieldVisitChecks",
                columns: new[] { "VisitId", "Point" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SupplierFieldVisits_CompanyId_Status",
                table: "SupplierFieldVisits",
                columns: new[] { "CompanyId", "Status" });

            // Derived from existing state, not a guess: every company approved before this migration was approved
            // under the documents rule (commercial register + tax card), so it is level 1 (Documents).
            // Old decision rows keep Level = NULL (unknown at the time), they are not rewritten.
            migrationBuilder.SqlDeferred("UPDATE [Companies] SET [VerificationLevel] = 1 WHERE [VerificationStatus] = 2;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The commercial register number became optional. Rolling back would need a value for companies that
            // registered without one, and we never invent data: stop instead of changing or losing rows.
            migrationBuilder.Sql(@"IF EXISTS (SELECT 1 FROM [CompanyContactDetails] WHERE [CommercialRegistrationNumber] IS NULL)
    THROW 50014, 'Rollback blocked: some companies have no commercial register number. Decide how to handle them first.', 1;");

            migrationBuilder.DropTable(
                name: "SupplierFieldVisitChecks");

            migrationBuilder.DropTable(
                name: "SupplierFieldVisits");

            migrationBuilder.DropIndex(
                name: "IX_CompanyContactDetails_CommercialRegistrationNumber",
                table: "CompanyContactDetails");

            migrationBuilder.DropColumn(
                name: "Level",
                table: "VerificationDecisions");

            migrationBuilder.DropColumn(
                name: "EstablishedYear",
                table: "Companies");

            migrationBuilder.DropColumn(
                name: "IssuesInvoices",
                table: "Companies");

            migrationBuilder.DropColumn(
                name: "MinimumOrder",
                table: "Companies");

            migrationBuilder.DropColumn(
                name: "VerificationLevel",
                table: "Companies");

            migrationBuilder.AlterColumn<string>(
                name: "CommercialRegistrationNumber",
                table: "CompanyContactDetails",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: false,
                defaultValue: "",
                oldClrType: typeof(string),
                oldType: "nvarchar(50)",
                oldMaxLength: 50,
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_CompanyContactDetails_CommercialRegistrationNumber",
                table: "CompanyContactDetails",
                column: "CommercialRegistrationNumber",
                unique: true);
        }
    }
}
