using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// P2 P-02. Data only. Stored phone numbers that have a clear Egyptian mobile shape are rewritten to +201XXXXXXXXX,
    /// the same rule as <c>EgyptianMobile.Normalize</c> (01XXXXXXXXX, +201XXXXXXXXX and 00201XXXXXXXXX, operator digit 0/1/2/5;
    /// spaces, dashes, brackets and Arabic-Indic digits are tolerated).
    /// Anything else (landlines, short or long numbers, unknown shapes) is NOT touched and NOT guessed; it is reported
    /// outside the migration (docs/reports/PHONE_NORMALIZATION_P02.md, IDs only).
    /// Every changed value is first written to the side table [PhoneNormalizationLog] (old and new value), and Down
    /// puts the old value back only where the row still holds the value this migration wrote, then drops the table.
    /// Columns (key): Users.PhoneNumber (Id) and CompanyContactDetails.CorporatePhone (CompanyId). No schema change on the model tables.
    /// </summary>
    [DbContext(typeof(DealZoneDbContext))]
    [Migration("20261210100000_NormalizeStoredMobiles")]
    public partial class NormalizeStoredMobiles : Migration
    {
        // Strips separators and maps Arabic-Indic / Persian digits to ASCII.
        private static string Clean(string col) =>
            $"TRANSLATE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(LTRIM(RTRIM({col})), N' ', N''), N'-', N''), N'(', N''), N')', N''), NCHAR(160), N''), " +
            "NCHAR(1632)+NCHAR(1633)+NCHAR(1634)+NCHAR(1635)+NCHAR(1636)+NCHAR(1637)+NCHAR(1638)+NCHAR(1639)+NCHAR(1640)+NCHAR(1641)+" +
            "NCHAR(1776)+NCHAR(1777)+NCHAR(1778)+NCHAR(1779)+NCHAR(1780)+NCHAR(1781)+NCHAR(1782)+NCHAR(1783)+NCHAR(1784)+NCHAR(1785), " +
            "N'01234567890123456789')";

        private const string D8 = "[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]";

        // The 10 digits 1XXXXXXXXX of a clear mobile, or NULL.
        private static string Core(string c) =>
            $"CASE WHEN {c} LIKE N'+201[0125]{D8}' THEN SUBSTRING({c}, 4, 10) " +
            $"WHEN {c} LIKE N'00201[0125]{D8}' THEN SUBSTRING({c}, 5, 10) " +
            $"WHEN {c} LIKE N'01[0125]{D8}' THEN SUBSTRING({c}, 2, 10) END";

        private static string LogAndUpdate(string table, string column, string key)
        {
            var clean = Clean($"t.[{column}]");
            var core = Core($"({clean})");
            return $@"
INSERT INTO [PhoneNormalizationLog] ([TableName], [ColumnName], [RowId], [OldValue], [NewValue])
SELECT N'{table}', N'{column}', t.[{key}], t.[{column}], N'+20' + ({core})
FROM [{table}] t
WHERE t.[{column}] IS NOT NULL AND ({core}) IS NOT NULL AND t.[{column}] <> N'+20' + ({core});

UPDATE t SET t.[{column}] = l.[NewValue]
FROM [{table}] t JOIN [PhoneNormalizationLog] l
  ON l.[TableName] = N'{table}' AND l.[ColumnName] = N'{column}' AND l.[RowId] = t.[{key}] AND l.[OldValue] = t.[{column}];";
        }

        private static string Restore(string table, string column, string key) => $@"
UPDATE t SET t.[{column}] = l.[OldValue]
FROM [{table}] t JOIN [PhoneNormalizationLog] l
  ON l.[TableName] = N'{table}' AND l.[ColumnName] = N'{column}' AND l.[RowId] = t.[{key}] AND l.[NewValue] = t.[{column}];";

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"
CREATE TABLE [PhoneNormalizationLog] (
    [Id] int IDENTITY(1,1) NOT NULL CONSTRAINT [PK_PhoneNormalizationLog] PRIMARY KEY,
    [TableName] nvarchar(100) NOT NULL,
    [ColumnName] nvarchar(100) NOT NULL,
    [RowId] uniqueidentifier NOT NULL,
    [OldValue] nvarchar(max) NOT NULL,
    [NewValue] nvarchar(max) NOT NULL,
    [ChangedAtUtc] datetime2 NOT NULL CONSTRAINT [DF_PhoneNormalizationLog_ChangedAtUtc] DEFAULT (SYSUTCDATETIME())
);");
            migrationBuilder.Sql(LogAndUpdate("Users", "PhoneNumber", "Id"));
            migrationBuilder.Sql(LogAndUpdate("CompanyContactDetails", "CorporatePhone", "CompanyId"));
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(Restore("Users", "PhoneNumber", "Id"));
            migrationBuilder.Sql(Restore("CompanyContactDetails", "CorporatePhone", "CompanyId"));
            migrationBuilder.Sql("DROP TABLE [PhoneNormalizationLog];");
        }
    }
}
