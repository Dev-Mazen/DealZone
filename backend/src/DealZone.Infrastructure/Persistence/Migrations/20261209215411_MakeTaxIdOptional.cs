using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class MakeTaxIdOptional : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // P2 A-11: the commercial register and the tax card are both optional. Additive: existing values stay.
            migrationBuilder.DropIndex(
                name: "IX_CompanyContactDetails_TaxIdNumber",
                table: "CompanyContactDetails");

            migrationBuilder.AlterColumn<string>(
                name: "TaxIdNumber",
                table: "CompanyContactDetails",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(50)",
                oldMaxLength: 50);

            migrationBuilder.CreateIndex(
                name: "IX_CompanyContactDetails_TaxIdNumber",
                table: "CompanyContactDetails",
                column: "TaxIdNumber",
                unique: true,
                filter: "[TaxIdNumber] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // P2 A-11: the tax ID became optional. Rolling back would need a value for companies that registered
            // without one, and we never invent data: stop instead of changing or losing rows (same rule as item 14).
            migrationBuilder.Sql(@"IF EXISTS (SELECT 1 FROM [CompanyContactDetails] WHERE [TaxIdNumber] IS NULL)
    THROW 50015, 'Rollback blocked: some companies have no tax ID number. Decide how to handle them first.', 1;");

            migrationBuilder.DropIndex(
                name: "IX_CompanyContactDetails_TaxIdNumber",
                table: "CompanyContactDetails");

            migrationBuilder.AlterColumn<string>(
                name: "TaxIdNumber",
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
                name: "IX_CompanyContactDetails_TaxIdNumber",
                table: "CompanyContactDetails",
                column: "TaxIdNumber",
                unique: true);
        }
    }
}
