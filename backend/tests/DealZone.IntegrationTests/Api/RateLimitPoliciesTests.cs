using System.Net;
using System.Reflection;
using System.Security.Claims;
using DealZone.Api.Controllers;
using DealZone.Api.Options;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;

namespace DealZone.IntegrationTests.Api;

/// <summary>P2 S-02: limits beyond login/register: a global net, uploads, writes and public reads. Every number is a setting.</summary>
public class RateLimitPoliciesTests
{
    private static DefaultHttpContext Ctx(string path = "/api/v1/rfqs", string? userId = null, string ip = "10.0.0.1")
    {
        var c = new DefaultHttpContext();
        c.Request.Path = path;
        c.Connection.RemoteIpAddress = IPAddress.Parse(ip);
        if (userId is not null)
            c.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, userId)], "test"));
        return c;
    }

    private static int Permits(System.Threading.RateLimiting.RateLimitPartition<string> p, int tries)
    {
        var limiter = p.Factory(p.PartitionKey);
        var ok = 0;
        for (var i = 0; i < tries; i++) if (limiter.AttemptAcquire().IsAcquired) ok++;
        return ok;
    }

    [Fact]
    public void SignedInUsersAreCountedOnTheirOwn_VisitorsByIp()
    {
        Assert.Equal("user:42", RateLimitPolicies.UserOrIp(Ctx(userId: "42")));
        Assert.Equal("ip:10.0.0.9", RateLimitPolicies.UserOrIp(Ctx(ip: "10.0.0.9")));
        // two users behind the same IP do not share a limit
        Assert.NotEqual(RateLimitPolicies.UserOrIp(Ctx(userId: "1")), RateLimitPolicies.UserOrIp(Ctx(userId: "2")));
    }

    [Fact]
    public void UploadLimit_ComesFromSettings_AndIsPerUser()
    {
        var opt = new RateLimitingOptions { UploadPermitLimit = 3 };
        var a = RateLimitPolicies.Partition(opt, RateLimitPolicies.Upload, "user:1", opt.UploadPermitLimit);
        var b = RateLimitPolicies.Partition(opt, RateLimitPolicies.Upload, "user:2", opt.UploadPermitLimit);
        Assert.NotEqual(a.PartitionKey, b.PartitionKey);
        Assert.Equal(3, Permits(a, 10));
    }

    [Fact]
    public void Global_CountsNormalRequests_ButNotHealthChecksOrWebhooks()
    {
        var opt = new RateLimitingOptions { GlobalPermitLimit = 5 };
        Assert.Equal(5, Permits(RateLimitPolicies.Global(opt, Ctx(userId: "7")), 20));
        Assert.Equal(20, Permits(RateLimitPolicies.Global(opt, Ctx("/health/live")), 20));
        Assert.Equal(20, Permits(RateLimitPolicies.Global(opt, Ctx("/api/shipping/webhooks/bosta")), 20));
    }

    [Fact]
    public void SwitchedOff_MeansNoLimitAnywhere()
    {
        var opt = new RateLimitingOptions { Enabled = false, GlobalPermitLimit = 1, UploadPermitLimit = 1 };
        Assert.Equal(10, Permits(RateLimitPolicies.Global(opt, Ctx()), 10));
        Assert.Equal(10, Permits(RateLimitPolicies.Partition(opt, RateLimitPolicies.Upload, "user:1", 1), 10));
    }

    [Fact]
    public void DefaultsAreGenerousForNormalUse()
    {
        var opt = new RateLimitingOptions();
        Assert.True(opt.GlobalPermitLimit >= 300 && opt.UploadPermitLimit >= 10 && opt.WritePermitLimit >= 10 && opt.PublicReadPermitLimit >= 60);
        Assert.True(opt.UploadPermitLimit < opt.WritePermitLimit && opt.WritePermitLimit < opt.GlobalPermitLimit);
    }

    [Theory]
    [InlineData(typeof(VerificationController), "UploadDocument", RateLimitPolicies.Upload)]
    [InlineData(typeof(PaymentReceiptsController), "Upload", RateLimitPolicies.Upload)]
    [InlineData(typeof(RfqsController), "CreateRfq", RateLimitPolicies.Write)]
    [InlineData(typeof(RfqOffersController), "SubmitOffer", RateLimitPolicies.Write)]
    [InlineData(typeof(CompaniesController), "GetPublicSuppliers", RateLimitPolicies.PublicRead)]
    [InlineData(typeof(CompaniesController), "GetPublicCompanyProfile", RateLimitPolicies.PublicRead)]
    [InlineData(typeof(CatalogController), "GetProducts", RateLimitPolicies.PublicRead)]
    public void EndpointsAreWired(Type controller, string action, string policy)
    {
        var method = controller.GetMethod(action, BindingFlags.Public | BindingFlags.Instance);
        Assert.NotNull(method);
        Assert.Contains(method!.GetCustomAttributes<EnableRateLimitingAttribute>(), a => a.PolicyName == policy);
    }
}
