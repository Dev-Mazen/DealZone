using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class UnifyOrderStatuses : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "LegacyStatusCode",
                table: "Deals",
                type: "int",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "OrderStatusHistory",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DealId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FromStatus = table.Column<int>(type: "int", nullable: true),
                    ToStatus = table.Column<int>(type: "int", nullable: false),
                    Actor = table.Column<int>(type: "int", nullable: false),
                    ChangedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Note = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    ChangedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OrderStatusHistory", x => x.Id);
                    table.ForeignKey(
                        name: "FK_OrderStatusHistory_Deals_DealId",
                        column: x => x.DealId,
                        principalTable: "Deals",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_OrderStatusHistory_DealId_ChangedAtUtc",
                table: "OrderStatusHistory",
                columns: new[] { "DealId", "ChangedAtUtc" });

            // Map old DealStatus values to the unified OrderStatus (mapping table in docs/DECISIONS_P1A.md).
            // Old: 0 AwaitingConfirmation, 1 Confirmed, 2 InProgress, 3 Disputed, 4 Completed, 5 Cancelled.
            // InProgress has no clear counterpart (no deposit receipt record existed), so it becomes Legacy (99).
            // The original value is kept in LegacyStatusCode so Down() restores it exactly.
            migrationBuilder.SqlDeferred(@"
UPDATE Deals SET LegacyStatusCode = Status WHERE Status BETWEEN 0 AND 5;
UPDATE Deals SET Status = CASE Status
    WHEN 0 THEN 30 WHEN 1 THEN 30 WHEN 2 THEN 99 WHEN 3 THEN 80 WHEN 4 THEN 60 WHEN 5 THEN 90 END
WHERE LegacyStatusCode IS NOT NULL;
UPDATE Deals SET PreviousStatus = CASE PreviousStatus
    WHEN 0 THEN 30 WHEN 1 THEN 30 WHEN 2 THEN 99 WHEN 3 THEN 80 WHEN 4 THEN 60 WHEN 5 THEN 90 END
WHERE PreviousStatus BETWEEN 0 AND 5;
INSERT INTO OrderStatusHistory (Id, DealId, FromStatus, ToStatus, Actor, ChangedByUserId, Note, ChangedAtUtc)
SELECT NEWID(), Id, NULL, Status, 8, NULL, CONCAT('migrated:', LegacyStatusCode), SYSDATETIMEOFFSET()
FROM Deals WHERE LegacyStatusCode IS NOT NULL;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Restore the original values; rows created after the migration are mapped back to the closest old value.
            migrationBuilder.Sql(@"
UPDATE Deals SET PreviousStatus = CASE PreviousStatus
    WHEN 30 THEN 1 WHEN 40 THEN 2 WHEN 50 THEN 2 WHEN 60 THEN 4 WHEN 70 THEN 4 WHEN 80 THEN 3 WHEN 90 THEN 5 WHEN 99 THEN 2 ELSE PreviousStatus END
WHERE PreviousStatus >= 10;
UPDATE Deals SET Status = LegacyStatusCode WHERE LegacyStatusCode IS NOT NULL;
UPDATE Deals SET Status = CASE
    WHEN Status = 30 AND (ConfirmedByBuyerAtUtc IS NULL OR ConfirmedBySupplierAtUtc IS NULL) THEN 0
    WHEN Status = 30 THEN 1 WHEN Status IN (40, 50, 99) THEN 2 WHEN Status IN (60, 70) THEN 4
    WHEN Status = 80 THEN 3 WHEN Status = 90 THEN 5 ELSE Status END
WHERE LegacyStatusCode IS NULL AND Status >= 10;");

            migrationBuilder.DropTable(
                name: "OrderStatusHistory");

            migrationBuilder.DropColumn(
                name: "LegacyStatusCode",
                table: "Deals");
        }
    }
}
