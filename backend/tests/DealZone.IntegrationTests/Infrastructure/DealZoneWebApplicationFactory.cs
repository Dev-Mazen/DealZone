using DealZone.IntegrationTests.Controllers;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

[assembly: CollectionBehavior(DisableTestParallelization = true)]

namespace DealZone.IntegrationTests.Infrastructure;

public class DealZoneWebApplicationFactory : WebApplicationFactory<Program>
{
    private static readonly Lazy<DisposableSqlServerDatabase> Database = new(() =>
    {
        var database = DisposableSqlServerDatabase.Create();
        using var db = database.CreateContext(ignorePendingModelChanges: true);
        db.Database.Migrate();
        return database;
    });

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        // Tests never depend on a local secret file or user-secrets: use a throwaway key per run.
        builder.UseSetting("JwtSettings:SecretKey", Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(48)));
        builder.ConfigureAppConfiguration((_, config) =>
        {
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["RateLimiting:Enabled"] = "false",
                ["EmailProvider"] = "Development",
                ["SeedDemoData"] = "false",
                ["ResetDemoData"] = "false"
            });
        });

        builder.ConfigureTestServices(services =>
        {
            services.AddControllers()
                .AddApplicationPart(typeof(TestExceptionsController).Assembly);

            Database.Value.ConfigureHostServices(services, ignorePendingModelChanges: true);
        });
    }
}

