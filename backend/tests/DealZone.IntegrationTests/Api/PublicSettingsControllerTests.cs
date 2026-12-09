using DealZone.Api.Controllers;
using DealZone.Infrastructure.Options;
using Microsoft.AspNetCore.Mvc;
using MsOptions = Microsoft.Extensions.Options.Options;

namespace DealZone.IntegrationTests.Api;

/// <summary>P2 L-08: the VAT rate shown in the direct-order estimate comes from configuration, not the frontend.</summary>
public class PublicSettingsControllerTests
{
    [Theory]
    [InlineData(0.14)]
    [InlineData(0.10)]
    public void ReturnsTheConfiguredVatRate(double rate)
    {
        var controller = new PublicSettingsController(MsOptions.Create(new PricingSettings { VatRate = (decimal)rate }));
        var ok = Assert.IsType<OkObjectResult>(controller.Get().Result);
        Assert.Equal((decimal)rate, Assert.IsType<PublicSettingsResponse>(ok.Value).VatRate);
    }
}
