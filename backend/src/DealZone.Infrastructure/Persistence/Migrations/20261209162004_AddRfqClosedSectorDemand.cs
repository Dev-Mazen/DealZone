using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddRfqClosedSectorDemand : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "ClosedSectorDemand",
                table: "Rfqs",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateIndex(
                name: "IX_Rfqs_ClosedSectorDemand",
                table: "Rfqs",
                column: "ClosedSectorDemand");

            // Backfill with the same rule as SectorGate: a submitted (non-draft, non-deleted) RFQ that has categories
            // and none of them in an open sector was a closed-sector request. Rows are only flagged, never changed otherwise.
            migrationBuilder.SqlDeferred(@"
;WITH Tree AS (
    SELECT Id, Id AS RootId FROM MaterialCategories WHERE ParentCategoryId IS NULL
    UNION ALL
    SELECT c.Id, t.RootId FROM MaterialCategories c JOIN Tree t ON c.ParentCategoryId = t.Id
),
RfqCats AS (
    SELECT RfqId, CategoryId FROM RfqItems
    UNION
    SELECT Id, TargetCategoryId FROM Rfqs WHERE TargetCategoryId IS NOT NULL
)
UPDATE r SET ClosedSectorDemand = 1
FROM Rfqs r
WHERE r.IsDeleted = 0 AND r.Status <> 0
  AND EXISTS (SELECT 1 FROM RfqCats rc WHERE rc.RfqId = r.Id)
  AND NOT EXISTS (
      SELECT 1 FROM RfqCats rc
      JOIN Tree t ON t.Id = rc.CategoryId
      JOIN MaterialCategories root ON root.Id = t.RootId
      WHERE rc.RfqId = r.Id AND root.IsOpen = 1)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Rfqs_ClosedSectorDemand",
                table: "Rfqs");

            migrationBuilder.DropColumn(
                name: "ClosedSectorDemand",
                table: "Rfqs");
        }
    }
}
