using DealZone.Domain.Companies;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Seeding;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Xunit;

namespace DealZone.IntegrationTests.Infrastructure;

public class SeederProofTests
{
    [Fact]
    public async Task Seeder_ProducesExpectedCompanyCounts_AndCompany6IsBuyer()
    {
        var database = DisposableSqlServerDatabase.Create();
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["SeedDemoData"] = "true",
                ["ResetDemoData"] = "true"
            })
            .Build();

        var services = new ServiceCollection();
        services.AddSingleton<IConfiguration>(config);
        services.AddLogging(b => b.AddConsole());
        services.AddSingleton<DealZone.Application.Common.Interfaces.IPasswordHasher, DealZone.Infrastructure.Services.PasswordHasherService>();
        services.AddDbContext<DealZoneDbContext>(options => database.Configure(options, ignorePendingModelChanges: true));
        await using var sp = services.BuildServiceProvider();
        await using var scope = sp.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<DealZoneDbContext>();
        await db.Database.MigrateAsync();

        await AdminUserSeeder.SeedAsync(scope.ServiceProvider);
        await CatalogSeeder.SeedAsync(scope.ServiceProvider);
        await DemoDataSeeder.SeedAsync(scope.ServiceProvider);

        var company6 = await db.Companies.IgnoreQueryFilters()
            .FirstOrDefaultAsync(c => c.Id == DemoDataSeeder.DualCompanyId);
        Assert.NotNull(company6);
        Assert.Equal(CompanyType.Buyer, company6.CompanyType);

        var sampleCompanies = await db.Companies.IgnoreQueryFilters()
            .Where(c => c.LegalName.Contains("[Sample]"))
            .ToListAsync();
        var buyers = sampleCompanies.Count(c => c.CompanyType == CompanyType.Buyer);
        var suppliers = sampleCompanies.Count(c => c.CompanyType == CompanyType.Supplier);

        Assert.Equal(4, buyers);
        Assert.Equal(6, suppliers);
    }
}
