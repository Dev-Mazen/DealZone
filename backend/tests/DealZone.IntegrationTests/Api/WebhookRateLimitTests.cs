using System.Reflection;
using DealZone.Api.Controllers;
using DealZone.Api.Options;
using Microsoft.AspNetCore.RateLimiting;

namespace DealZone.IntegrationTests.Api;

/// <summary>P2 P-07: the anonymous shipping webhook has its own limit per client IP, read from configuration.</summary>
public class WebhookRateLimitTests
{
    [Fact]
    public void Endpoint_UsesTheWebhookPolicy()
    {
        var method = typeof(ShipmentWebhooksController).GetMethod(nameof(ShipmentWebhooksController.Receive))!;
        Assert.Equal(RateLimitPolicies.ShippingWebhook, method.GetCustomAttribute<EnableRateLimitingAttribute>()?.PolicyName);
    }

    [Fact]
    public void Limit_ComesFromConfig_AndIsPerIp()
    {
        var opt = new RateLimitingOptions { WebhookPermitLimit = 3, WindowSeconds = 60 };
        var a = RateLimitPolicies.Webhook(opt, "10.0.0.1");
        var b = RateLimitPolicies.Webhook(opt, "10.0.0.2");
        Assert.NotEqual(a.PartitionKey, b.PartitionKey);

        var limiter = a.Factory(a.PartitionKey);
        for (var i = 0; i < 3; i++) Assert.True(limiter.AttemptAcquire().IsAcquired);
        Assert.False(limiter.AttemptAcquire().IsAcquired);
    }

    [Fact]
    public void Disabled_MeansNoLimit()
    {
        var p = RateLimitPolicies.Webhook(new RateLimitingOptions { Enabled = false, WebhookPermitLimit = 1 }, "10.0.0.1");
        var limiter = p.Factory(p.PartitionKey);
        for (var i = 0; i < 10; i++) Assert.True(limiter.AttemptAcquire().IsAcquired);
    }
}
