using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Seeding;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Xunit;

namespace DealZone.IntegrationTests.Catalog;

/// <summary>
/// DB-free (EF InMemory). Production must get the reference data the site needs (units, the three sectors with
/// spec templates, only textiles open) and never the sample materials or products with invented prices.
/// </summary>
public class CatalogSeederReferenceDataTests
{
    private static ServiceProvider Services()
    {
        var dbName = $"dz-seed-{Guid.NewGuid():N}";
        return new ServiceCollection()
            .AddLogging(b => b.SetMinimumLevel(LogLevel.Warning))
            .AddDbContext<DealZoneDbContext>(o => o
                .UseInMemoryDatabase(dbName)
                .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)))
            .BuildServiceProvider();
    }

    [Fact]
    public async Task Production_mode_seeds_reference_data_only_and_is_idempotent()
    {
        await using var sp = Services();

        await CatalogSeeder.SeedAsync(sp, includeSamples: false);
        await CatalogSeeder.SeedAsync(sp, includeSamples: false);

        await using var scope = sp.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DealZoneDbContext>();

        Assert.Equal(6, await db.UnitsOfMeasure.CountAsync());

        var sectors = await db.MaterialCategories.IgnoreQueryFilters().Where(c => c.ParentCategoryId == null).ToListAsync();
        Assert.Equal(new[] { "FOOD", "METALS", "TEXTILES" }, sectors.Select(s => s.Code).OrderBy(c => c).ToArray());
        Assert.All(sectors, s => Assert.False(string.IsNullOrWhiteSpace(s.SpecTemplateJson)));
        Assert.True(sectors.Single(s => s.Code == "TEXTILES").IsOpen);
        Assert.False(sectors.Single(s => s.Code == "FOOD").IsOpen);
        Assert.False(sectors.Single(s => s.Code == "METALS").IsOpen);

        Assert.Empty(await db.Materials.IgnoreQueryFilters().ToListAsync());
        Assert.Empty(await db.CatalogProducts.IgnoreQueryFilters().ToListAsync());
    }

    [Fact]
    public async Task Development_mode_still_adds_sample_materials()
    {
        await using var sp = Services();

        await CatalogSeeder.SeedAsync(sp, includeSamples: true);

        await using var scope = sp.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DealZoneDbContext>();
        Assert.Equal(3, await db.Materials.IgnoreQueryFilters().CountAsync());
    }
}
