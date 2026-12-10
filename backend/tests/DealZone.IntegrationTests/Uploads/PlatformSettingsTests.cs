using DealZone.Infrastructure.Options;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace DealZone.IntegrationTests.Uploads;

/// <summary>P2 D-08: currency, RFQ reopen days and direct-purchase validity are settings; the defaults are the old values.</summary>
public class PlatformSettingsTests
{
    [Fact]
    public void Defaults_AreTheOldHardCodedValues()
    {
        Assert.Equal("EGP", new PlatformSettings().CurrencyOr(null));
        Assert.Equal(7, new RfqSettings().EffectiveReopenDays);
        Assert.Equal(30, new DirectPurchaseSettings().EffectiveValidityDays);
    }

    [Fact]
    public void ConfigurationChangesThem_AndAnExplicitCurrencyStillWins()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Platform:Currency"] = "usd", ["Rfq:ReopenDays"] = "3", ["DirectPurchase:ValidityDays"] = "10",
        }).Build();

        var platform = config.GetSection(PlatformSettings.SectionName).Get<PlatformSettings>()!;
        Assert.Equal("USD", platform.CurrencyOr(""));
        Assert.Equal("SAR", platform.CurrencyOr(" sar "));
        Assert.Equal(3, config.GetSection(RfqSettings.SectionName).Get<RfqSettings>()!.EffectiveReopenDays);
        Assert.Equal(10, config.GetSection(DirectPurchaseSettings.SectionName).Get<DirectPurchaseSettings>()!.EffectiveValidityDays);
    }

    [Fact]
    public void ABadValue_FallsBackToTheDefault_InsteadOfBreakingTheFlow()
    {
        Assert.Equal(7, new RfqSettings { ReopenDays = 0 }.EffectiveReopenDays);
        Assert.Equal(30, new DirectPurchaseSettings { ValidityDays = -5 }.EffectiveValidityDays);
        Assert.Equal("EGP", new PlatformSettings { Currency = " " }.CurrencyOr(null));
    }
}
