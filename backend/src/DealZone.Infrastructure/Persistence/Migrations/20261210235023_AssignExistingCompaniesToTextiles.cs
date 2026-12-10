using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AssignExistingCompaniesToTextiles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Decision (Youssef): every company registered before sectors existed is a textiles company.
            // Only rows with no sector are touched; a company that chose another sector keeps it.
            // If the TEXTILES root category is missing the subquery is NULL and nothing changes.
            migrationBuilder.Sql(@"
UPDATE c
SET c.SectorId = (SELECT TOP (1) m.Id FROM MaterialCategories m WHERE m.Code = 'TEXTILES' AND m.ParentCategoryId IS NULL)
FROM Companies c
WHERE c.SectorId IS NULL
  AND EXISTS (SELECT 1 FROM MaterialCategories m WHERE m.Code = 'TEXTILES' AND m.ParentCategoryId IS NULL);");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Intentionally a no-op: after Up we cannot tell which companies had no sector and which chose Textiles
            // themselves, so clearing SectorId would destroy real choices.
        }
    }
}
