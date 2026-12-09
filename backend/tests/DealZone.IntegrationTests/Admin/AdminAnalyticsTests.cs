using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Deals;
using DealZone.Domain.Offers;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Orders;
using DealZone.IntegrationTests.Privacy;
using Microsoft.Extensions.Logging.Abstractions;

namespace DealZone.IntegrationTests.Admin;

/// <summary>P2 L-01 / S-06 / T-08: analytics use one volume rule, one date filter, and send month dates (not English labels).</summary>
public class AdminAnalyticsTests : OrderFlowTestBase
{
    private AdminService Admin() => new(Db, User, TestServiceKit.NoOp<IFileStorageService>(), TestServiceKit.NoOp<IEmailService>(),
        TestServiceKit.NoOp<INotificationService>(), Clock, NullLogger<AdminService>.Instance);

    private Deal DealAt(DateTimeOffset createdAt, OrderStatus status, bool poConfirmed, decimal price)
    {
        var d = NewDeal(status, poConfirmed, price);
        var row = Db.Deals.Single(x => x.Id == d.Id);
        row.CreatedAtUtc = createdAt;
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
        return d;
    }

    private void OfferAt(DateTimeOffset submittedAt, OfferStatus status)
    {
        Db.Offers.Add(new Offer
        {
            Id = Guid.NewGuid(), OfferNumber = "OF-" + Guid.NewGuid().ToString("N")[..6], RfqId = Guid.NewGuid(),
            SupplierCompanyId = Supplier.Id, Status = status, TotalAmount = 1m, SubmittedAtUtc = submittedAt,
        });
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
    }

    [Theory]
    [InlineData(OrderStatus.Confirmed, true, true)]
    [InlineData(OrderStatus.Confirmed, false, false)]   // PO not confirmed by both
    [InlineData(OrderStatus.DepositPaid, true, true)]
    [InlineData(OrderStatus.Delivered, true, true)]
    [InlineData(OrderStatus.Completed, true, true)]
    [InlineData(OrderStatus.Rated, true, true)]
    [InlineData(OrderStatus.Cancelled, true, false)]
    [InlineData(OrderStatus.Disputed, true, false)]
    [InlineData(OrderStatus.Legacy, true, false)]
    public void VolumeRule(OrderStatus status, bool both, bool expected)
        => Assert.Equal(expected, AdminService.CountsAsTradedVolume(status, both));

    [Fact]
    public async Task MonthlyVolume_UsesTheSameRuleAsTheTotal()
    {
        ActAsAdmin();
        var thisMonth = new DateTimeOffset(Clock.UtcNow.Year, Clock.UtcNow.Month, 1, 0, 0, 0, TimeSpan.Zero);
        DealAt(thisMonth.AddDays(1), OrderStatus.Completed, true, 1_000m);    // counted
        DealAt(thisMonth.AddDays(2), OrderStatus.Cancelled, true, 50_000m);   // not counted
        DealAt(thisMonth.AddDays(3), OrderStatus.Confirmed, false, 70_000m);  // PO not confirmed: not counted
        DealAt(thisMonth.AddMonths(-2).AddDays(5), OrderStatus.Delivered, true, 2_000m);

        var r = await Admin().GetAnalyticsAsync();

        Assert.Equal(3_000m, r.Kpis.TotalTradedVolumeEgp);
        Assert.Equal(r.Kpis.TotalTradedVolumeEgp, r.Activity.Sum(a => a.TradedVolume));
        Assert.Equal(6, r.Activity.Count);
        var last = r.Activity[^1];
        Assert.Equal(thisMonth, last.PeriodStartUtc);
        Assert.Equal(thisMonth.ToString("yyyy-MM"), last.Period);
        Assert.Equal(3, last.NewDeals);
        Assert.Equal(1_000m, last.TradedVolume);
        Assert.Equal(2_000m, r.Activity[^3].TradedVolume);
        Assert.Equal(1, r.Kpis.AwaitingConfirmationDeals);
        Assert.Equal(1, r.Kpis.CompletedDeals);
        Assert.Equal(1, r.Kpis.CancelledDeals);
    }

    [Fact]
    public async Task DateFilter_AppliesToAcceptedAndRejectedQuotes()
    {
        ActAsAdmin();
        var inside = Clock.UtcNow.AddDays(-2);
        var outside = Clock.UtcNow.AddDays(-60);
        OfferAt(inside, OfferStatus.Accepted);
        OfferAt(outside, OfferStatus.Accepted);
        OfferAt(inside, OfferStatus.Rejected);
        OfferAt(outside, OfferStatus.Rejected);
        OfferAt(outside, OfferStatus.Submitted);

        var all = await Admin().GetAnalyticsAsync();
        Assert.Equal(2, all.Kpis.AcceptedOffers);
        Assert.Equal(2, all.Kpis.RejectedOffers);
        Assert.Equal(5, all.Kpis.TotalOffers);

        var filtered = await Admin().GetAnalyticsAsync(Clock.UtcNow.AddDays(-7), Clock.UtcNow);
        Assert.Equal(1, filtered.Kpis.AcceptedOffers);
        Assert.Equal(1, filtered.Kpis.RejectedOffers);
        Assert.Equal(2, filtered.Kpis.TotalOffers);
        Assert.Equal(1, filtered.Kpis.SupplierCompaniesCount);
    }
}
