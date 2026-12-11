using System.Reflection;
using DealZone.Api.Controllers;
using DealZone.Api.Infrastructure;
using DealZone.Application.Common.Features;
using DealZone.Application.Common.Interfaces;
using DealZone.Infrastructure.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace DealZone.IntegrationTests.Endpoints;

/// <summary>
/// DB-free tests for feature flag enforcement on the API.
/// </summary>
public class FeatureFlagFilterTests
{
    private static IFeatureFlags Flags(params (string Key, string Value)[] values)
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(values.ToDictionary(
                v => $"{FeatureFlagNames.SectionName}:{v.Key}",
                v => (string?)v.Value))
            .Build();
        return new ConfigurationFeatureFlags(config);
    }

    private static ResourceExecutingContext CreateContext(IFeatureFlags? flags)
    {
        var services = new ServiceCollection();
        if (flags is not null)
        {
            services.AddSingleton(flags);
        }

        var httpContext = new DefaultHttpContext { RequestServices = services.BuildServiceProvider() };
        httpContext.Request.Path = "/api/v1/purchases/direct";
        var actionContext = new ActionContext(httpContext, new RouteData(), new ActionDescriptor());
        return new ResourceExecutingContext(actionContext, new List<IFilterMetadata>(), new List<IValueProviderFactory>());
    }

    private static async Task<(ResourceExecutingContext Context, bool NextCalled)> RunAsync(string feature, IFeatureFlags? flags)
    {
        var context = CreateContext(flags);
        var nextCalled = false;
        var filter = new RequireFeatureAttribute(feature);

        await filter.OnResourceExecutionAsync(context, () =>
        {
            nextCalled = true;
            return Task.FromResult(new ResourceExecutedContext(context, new List<IFilterMetadata>()));
        });

        return (context, nextCalled);
    }

    [Fact]
    public async Task Returns404_AndSkipsAction_WhenFlagIsOff()
    {
        var (context, nextCalled) = await RunAsync(
            FeatureFlagNames.DirectPurchase,
            Flags((FeatureFlagNames.ProductCatalog, "true"), (FeatureFlagNames.DirectPurchase, "false")));

        Assert.False(nextCalled);
        var result = Assert.IsType<NotFoundObjectResult>(context.Result);
        var problem = Assert.IsType<ProblemDetails>(result.Value);
        Assert.Equal(StatusCodes.Status404NotFound, problem.Status);
    }

    [Fact]
    public async Task CallsAction_WhenFlagIsOn()
    {
        var (context, nextCalled) = await RunAsync(
            FeatureFlagNames.DirectPurchase,
            Flags((FeatureFlagNames.ProductCatalog, "true"), (FeatureFlagNames.DirectPurchase, "true")));

        Assert.True(nextCalled);
        Assert.Null(context.Result);
    }

    [Fact]
    public async Task Returns404_WhenFlagIsMissingFromConfiguration()
    {
        var (context, nextCalled) = await RunAsync(FeatureFlagNames.ProductCatalog, Flags());

        Assert.False(nextCalled);
        Assert.IsType<NotFoundObjectResult>(context.Result);
    }

    [Theory]
    [InlineData(FeatureFlagNames.DirectPurchase)]
    [InlineData(FeatureFlagNames.ProductNegotiation)]
    public async Task Returns404_ForDependent_WhenProductCatalogIsOff(string dependent)
    {
        var (context, nextCalled) = await RunAsync(
            dependent,
            Flags((FeatureFlagNames.ProductCatalog, "false"), (dependent, "true")));

        Assert.False(nextCalled);
        Assert.IsType<NotFoundObjectResult>(context.Result);
    }

    [Fact]
    public async Task Returns404_WhenFlagServiceIsNotRegistered()
    {
        var (context, nextCalled) = await RunAsync(FeatureFlagNames.ProductCatalog, flags: null);

        Assert.False(nextCalled);
        Assert.IsType<NotFoundObjectResult>(context.Result);
    }

    [Fact]
    public void GetAll_AppliesDependencies()
    {
        var all = Flags(
            (FeatureFlagNames.ProductCatalog, "false"),
            (FeatureFlagNames.DirectPurchase, "true"),
            (FeatureFlagNames.ProductNegotiation, "true")).GetAll();

        Assert.False(all[FeatureFlagNames.ProductCatalog]);
        Assert.False(all[FeatureFlagNames.DirectPurchase]);
        Assert.False(all[FeatureFlagNames.ProductNegotiation]);
        Assert.False(all[FeatureFlagNames.OffScopeSupplierSectors]);
        Assert.False(all[FeatureFlagNames.AdminShippingPartners]);
        Assert.False(all[FeatureFlagNames.LegalPages]);
    }

    // ── Wiring: which endpoints are gated ────────────────────────────────

    private static string? FeatureOf(Type controller, string action)
        => controller.GetMethod(action, BindingFlags.Public | BindingFlags.Instance)!
            .GetCustomAttributes<RequireFeatureAttribute>()
            .SingleOrDefault()?.FeatureName;

    [Theory]
    [InlineData(typeof(AdminShippingController), "CreateProvider", FeatureFlagNames.AdminShippingPartners)]
    [InlineData(typeof(AdminShippingController), "GetProviders", FeatureFlagNames.AdminShippingPartners)]
    [InlineData(typeof(AdminShippingController), "GetProviderById", FeatureFlagNames.AdminShippingPartners)]
    [InlineData(typeof(AdminShippingController), "UpdateProvider", FeatureFlagNames.AdminShippingPartners)]
    [InlineData(typeof(AdminShippingController), "ActivateProvider", FeatureFlagNames.AdminShippingPartners)]
    [InlineData(typeof(AdminShippingController), "DeactivateProvider", FeatureFlagNames.AdminShippingPartners)]
    [InlineData(typeof(AdminShippingController), "DeleteProvider", FeatureFlagNames.AdminShippingPartners)]
    [InlineData(typeof(CatalogController), "GetProducts", FeatureFlagNames.ProductCatalog)]
    [InlineData(typeof(CatalogController), "GetProductById", FeatureFlagNames.ProductCatalog)]
    [InlineData(typeof(CatalogController), "GetMyProducts", FeatureFlagNames.ProductCatalog)]
    [InlineData(typeof(CatalogController), "CreateProduct", FeatureFlagNames.ProductCatalog)]
    [InlineData(typeof(CatalogController), "UpdateProduct", FeatureFlagNames.ProductCatalog)]
    [InlineData(typeof(CatalogController), "DeleteProduct", FeatureFlagNames.ProductCatalog)]
    [InlineData(typeof(CatalogController), "DirectPurchaseProduct", FeatureFlagNames.DirectPurchase)]
    public void CatalogWriteAndListingEndpoints_AreGated(Type controller, string action, string feature)
    {
        Assert.Equal(feature, FeatureOf(controller, action));
    }

    [Fact]
    public void PurchaseAndNegotiationWrites_AreGated_ButReadsStayOpen()
    {
        var purchases = typeof(PurchasesController);
        var negotiations = typeof(NegotiationsController);

        // Every action that creates or changes data is gated...
        var gatedPurchaseActions = purchases.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpPostAttribute>().Any());
        Assert.All(gatedPurchaseActions, m =>
            Assert.Equal(FeatureFlagNames.DirectPurchase, m.GetCustomAttribute<RequireFeatureAttribute>()?.FeatureName));

        var negotiationWrites = negotiations.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpPostAttribute>().Any());
        Assert.All(negotiationWrites, m =>
            Assert.Equal(FeatureFlagNames.ProductNegotiation, m.GetCustomAttribute<RequireFeatureAttribute>()?.FeatureName));

        // ...while reading existing purchases and negotiations always works.
        var reads = purchases.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Concat(negotiations.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
            .Where(m => m.GetCustomAttributes<HttpGetAttribute>().Any())
            .ToList();
        Assert.NotEmpty(reads);
        Assert.All(reads, m => Assert.Null(m.GetCustomAttribute<RequireFeatureAttribute>()));
    }

    [Fact]
    public void EveryRequireFeature_UsesAKnownFlag()
    {
        var used = typeof(ApiControllerBase).Assembly.GetTypes()
            .SelectMany(t => t.GetMethods().Cast<MemberInfo>().Append(t))
            .SelectMany(m => m.GetCustomAttributes<RequireFeatureAttribute>())
            .Select(a => a.FeatureName)
            .Distinct();

        Assert.All(used, name => Assert.Contains(name, FeatureFlagNames.All));
    }
}
