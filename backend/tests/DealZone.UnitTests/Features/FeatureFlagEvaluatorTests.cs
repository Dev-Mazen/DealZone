using DealZone.Application.Common.Features;
using DealZone.Application.Companies.DTOs;

namespace DealZone.UnitTests.Features;

public class FeatureFlagEvaluatorTests
{
    private static Func<string, string?> Config(params (string Key, string? Value)[] values)
    {
        var map = values.ToDictionary(v => v.Key, v => v.Value, StringComparer.OrdinalIgnoreCase);
        return key => map.TryGetValue(key, out var value) ? value : null;
    }

    [Fact]
    public void MissingFlag_IsOff()
    {
        Assert.False(FeatureFlagEvaluator.IsEnabled(FeatureFlagNames.ProductCatalog, Config()));
    }

    [Theory]
    [InlineData("true", true)]
    [InlineData("True", true)]
    [InlineData(" true ", true)]
    [InlineData("false", false)]
    [InlineData("", false)]
    [InlineData("yes", false)]
    [InlineData("1", false)]
    public void RawValue_IsParsedStrictly(string raw, bool expected)
    {
        var result = FeatureFlagEvaluator.IsEnabled(
            FeatureFlagNames.ProductCatalog,
            Config((FeatureFlagNames.ProductCatalog, raw)));

        Assert.Equal(expected, result);
    }

    [Theory]
    [InlineData(FeatureFlagNames.DirectPurchase)]
    [InlineData(FeatureFlagNames.ProductNegotiation)]
    public void Dependent_IsOff_WhenProductCatalogIsOff(string dependent)
    {
        var config = Config((FeatureFlagNames.ProductCatalog, "false"), (dependent, "true"));

        Assert.False(FeatureFlagEvaluator.IsEnabled(dependent, config));
    }

    [Theory]
    [InlineData(FeatureFlagNames.DirectPurchase)]
    [InlineData(FeatureFlagNames.ProductNegotiation)]
    public void Dependent_IsOff_WhenProductCatalogIsMissing(string dependent)
    {
        Assert.False(FeatureFlagEvaluator.IsEnabled(dependent, Config((dependent, "true"))));
    }

    [Theory]
    [InlineData(FeatureFlagNames.DirectPurchase)]
    [InlineData(FeatureFlagNames.ProductNegotiation)]
    public void Dependent_IsOn_WhenItAndProductCatalogAreOn(string dependent)
    {
        var config = Config((FeatureFlagNames.ProductCatalog, "true"), (dependent, "true"));

        Assert.True(FeatureFlagEvaluator.IsEnabled(dependent, config));
    }

    [Fact]
    public void ProductCatalog_DoesNotDependOnItsDependents()
    {
        var config = Config(
            (FeatureFlagNames.ProductCatalog, "true"),
            (FeatureFlagNames.DirectPurchase, "false"));

        Assert.True(FeatureFlagEvaluator.IsEnabled(FeatureFlagNames.ProductCatalog, config));
    }

    [Fact]
    public void UnknownOrBlankName_IsOff()
    {
        var config = Config(("SomethingElse", "true"));

        Assert.False(FeatureFlagEvaluator.IsEnabled("", config));
        Assert.True(FeatureFlagEvaluator.IsEnabled("SomethingElse", config));
        Assert.False(FeatureFlagEvaluator.IsEnabled("NotConfigured", config));
    }
}

public class IndustrySectorFilterTests
{
    private static readonly IndustrySectorOption[] Options =
    [
        new() { Value = "Textiles & Industrial Fibers", NameAr = "نسيج", NameEn = "Textiles", InScope = true },
        new() { Value = "Polymers & Plastics", NameAr = "بوليمرات", NameEn = "Polymers", InScope = false },
        new() { Value = "  ", NameAr = "x", NameEn = "x", InScope = true },
    ];

    [Fact]
    public void OffScopeSectors_AreHidden_WhenFlagIsOff()
    {
        var visible = IndustrySectorFilter.Visible(Options, showOffScope: false);

        Assert.Equal(["Textiles & Industrial Fibers"], visible.Select(v => v.Value));
    }

    [Fact]
    public void OffScopeSectors_AreShown_WhenFlagIsOn()
    {
        var visible = IndustrySectorFilter.Visible(Options, showOffScope: true);

        Assert.Equal(["Textiles & Industrial Fibers", "Polymers & Plastics"], visible.Select(v => v.Value));
    }
}
