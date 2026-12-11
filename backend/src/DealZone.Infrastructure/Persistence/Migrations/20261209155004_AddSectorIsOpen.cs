using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSectorIsOpen : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsOpen",
                table: "MaterialCategories",
                type: "bit",
                nullable: false,
                defaultValue: true);

            // Target: only textiles is open now. Close every other root sector (admin can reopen them).
            // Rows, products and RFQs are untouched; only their visibility changes.
            migrationBuilder.SqlDeferred(
                "UPDATE MaterialCategories SET IsOpen = 0 WHERE ParentCategoryId IS NULL AND Code <> 'TEXTILES'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "IsOpen",
                table: "MaterialCategories");
        }
    }
}
