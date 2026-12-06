using DealZone.IntegrationTests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace DealZone.IntegrationTests.Persistence;

public class EmptyDatabaseMigrationTests
{
    [Fact]
    public async Task MigrateEmptyDatabase_ToLatest_ShouldSucceedWithZeroPendingMigrations()
    {
        var database = DisposableSqlServerDatabase.Create();
        await using var db = database.CreateContext(ignorePendingModelChanges: true);

        await db.Database.MigrateAsync();

        var pending = await db.Database.GetPendingMigrationsAsync();
        Assert.Empty(pending);

        var applied = await db.Database.GetAppliedMigrationsAsync();
        Assert.NotEmpty(applied);
    }
}
