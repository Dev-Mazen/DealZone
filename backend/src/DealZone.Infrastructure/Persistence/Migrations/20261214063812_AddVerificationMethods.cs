using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddVerificationMethods : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "DocumentsVerificationStatus",
                table: "Companies",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "FieldVisitVerificationStatus",
                table: "Companies",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "VerificationMethod",
                table: "Companies",
                type: "int",
                nullable: false,
                defaultValue: 0);

            // Existing companies keep their data: derive the chosen method once from what they already have
            // (same rule as VerificationRules.EnsureMethod) and copy the overall status to the matching track.
            // Statuses are stored as ints: 0 Pending, 1 UnderReview, 2 Approved, 3 Rejected, 5 ChangesRequired.
            // Companies that never submitted (Pending) stay at method 0 = not chosen yet.
            migrationBuilder.SqlDeferred(@"
UPDATE c SET
  VerificationMethod = x.Method,
  DocumentsVerificationStatus = CASE WHEN x.Method IN (1, 3) THEN c.VerificationStatus ELSE 0 END,
  FieldVisitVerificationStatus = CASE WHEN x.Method IN (2, 3) THEN c.VerificationStatus ELSE 0 END
FROM Companies c
CROSS APPLY (SELECT
  CASE
    WHEN c.VerificationStatus = 2 AND c.VerificationLevel = 2 THEN
      CASE WHEN EXISTS (SELECT 1 FROM VerificationDocuments d WHERE d.CompanyId = c.Id AND d.DocumentType = 1)
            AND EXISTS (SELECT 1 FROM VerificationDocuments d WHERE d.CompanyId = c.Id AND d.DocumentType = 2) THEN 3 ELSE 2 END
    WHEN c.VerificationStatus = 2 THEN 1
    WHEN EXISTS (SELECT 1 FROM VerificationDocuments d WHERE d.CompanyId = c.Id AND d.DocumentType = 1)
     AND EXISTS (SELECT 1 FROM VerificationDocuments d WHERE d.CompanyId = c.Id AND d.DocumentType = 2) THEN 1
    ELSE 2
  END AS Method) x
WHERE c.VerificationStatus <> 0 AND c.VerificationMethod = 0;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DocumentsVerificationStatus",
                table: "Companies");

            migrationBuilder.DropColumn(
                name: "FieldVisitVerificationStatus",
                table: "Companies");

            migrationBuilder.DropColumn(
                name: "VerificationMethod",
                table: "Companies");
        }
    }
}
