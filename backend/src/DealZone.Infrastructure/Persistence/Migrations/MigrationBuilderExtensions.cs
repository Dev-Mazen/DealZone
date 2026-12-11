using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.EntityFrameworkCore.Migrations.Operations.Builders;

namespace DealZone.Infrastructure.Persistence.Migrations;

internal static class MigrationBuilderExtensions
{
    /// <summary>
    /// Raw SQL wrapped in <c>EXEC(N'...')</c>. Use it when the SQL reads a column or table created earlier in the same
    /// migration. In an idempotent script (<c>dotnet ef migrations script --idempotent</c>) the whole migration is one
    /// batch, and SQL Server compiles the batch before running it, so the new column does not exist yet
    /// ("Invalid column name"). EXEC compiles the SQL only when it runs. The effect is the same as <c>Sql</c>.
    /// </summary>
    public static OperationBuilder<SqlOperation> SqlDeferred(this MigrationBuilder migrationBuilder, string sql)
        => migrationBuilder.Sql("EXEC(N'" + sql.Replace("'", "''") + "');");
}
