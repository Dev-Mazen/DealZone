using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Data only (no schema change): applies Youssef's decision (2026-12-09) on the two demo deals left in the Legacy
    /// status by the unified-status migration. Each change runs only if the deal is still in the exact state the
    /// decision was made on, so it never touches anything else. Every change is logged in OrderStatusHistory as an admin
    /// change ("admin.change"). Down restores the previous values and removes those two history rows.
    /// - DZ-DEAL-2026-0042: Legacy (99) -> Confirmed (30). Both confirmations are proven; no deposit receipt.
    /// - DZ-DEAL-2026-0035: stays Disputed (80); PreviousStatus Legacy (99) -> Confirmed (30).
    /// </summary>
    [DbContext(typeof(DealZoneDbContext))]
    [Migration("20261209170000_ResolveLegacyDemoDeals")]
    public partial class ResolveLegacyDemoDeals : Migration
    {
        private const string History0042 = "6A1E0042-0000-4000-8000-00000000D042";
        private const string History0035 = "6A1E0035-0000-4000-8000-00000000D035";

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql($@"
DECLARE @now datetimeoffset = SYSDATETIMEOFFSET();
DECLARE @id uniqueidentifier;

SELECT @id = [Id] FROM [Deals] WHERE [DealNumber] = N'DZ-DEAL-2026-0042' AND [Status] = 99;
IF @id IS NOT NULL
BEGIN
    UPDATE [Deals] SET [Status] = 30 WHERE [Id] = @id;
    INSERT INTO [OrderStatusHistory] ([Id], [DealId], [FromStatus], [ToStatus], [Actor], [ChangedByUserId], [Note], [ChangedAtUtc])
    VALUES ('{History0042}', @id, 99, 30, 4, NULL, N'admin.change', @now);
END

SET @id = NULL;
SELECT @id = [Id] FROM [Deals] WHERE [DealNumber] = N'DZ-DEAL-2026-0035' AND [Status] = 80 AND [PreviousStatus] = 99;
IF @id IS NOT NULL
BEGIN
    UPDATE [Deals] SET [PreviousStatus] = 30 WHERE [Id] = @id;
    INSERT INTO [OrderStatusHistory] ([Id], [DealId], [FromStatus], [ToStatus], [Actor], [ChangedByUserId], [Note], [ChangedAtUtc])
    VALUES ('{History0035}', @id, 80, 80, 4, NULL, N'admin.change', @now);
END");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Only rows this migration changed (found through its own history rows) are restored.
            migrationBuilder.Sql($@"
UPDATE d SET d.[Status] = 99
FROM [Deals] d JOIN [OrderStatusHistory] h ON h.[DealId] = d.[Id]
WHERE h.[Id] = '{History0042}' AND d.[Status] = 30;

UPDATE d SET d.[PreviousStatus] = 99
FROM [Deals] d JOIN [OrderStatusHistory] h ON h.[DealId] = d.[Id]
WHERE h.[Id] = '{History0035}' AND d.[Status] = 80 AND d.[PreviousStatus] = 30;

DELETE FROM [OrderStatusHistory] WHERE [Id] IN ('{History0042}', '{History0035}');");
        }
    }
}
