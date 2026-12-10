using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Offers.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Privacy;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DealZone.IntegrationTests.Orders;

/// <summary>Round two C: the structured payment plan (deposit % + when the balance is due) on the quote, the deal and the order flow.</summary>
public class PaymentPlanTests : OrderFlowTestBase
{
    private readonly Rfq _rfq;
    private readonly Guid _itemId = Guid.NewGuid();

    public PaymentPlanTests()
    {
        var category = new MaterialCategory { Id = Guid.NewGuid(), Code = "TEXTILES", NameEn = "Textiles", NameAr = "منسوجات", IsActive = true };
        _rfq = new Rfq
        {
            Id = Guid.NewGuid(), RfqNumber = "RFQ-T3", Title = "Cotton", BuyerCompanyId = Buyer.Id, Status = RfqStatus.Published,
            DeliveryGovernorate = "Cairo", DeliveryGovernorateCode = "cairo", DeliveryCity = "Nasr City", DeliveryAddress = "x",
            TargetCategoryId = category.Id, ClosingDateUtc = Clock.UtcNow.AddDays(10), PublishedAtUtc = Clock.UtcNow,
        };
        _rfq.Items.Add(new RfqItem { Id = _itemId, CategoryId = category.Id, MaterialName = "Cotton", Quantity = 10, Unit = MaterialUnit.Kilogram, LineNumber = 1 });
        Db.MaterialCategories.Add(category);
        Db.Rfqs.Add(_rfq);
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
    }

    private OfferService Offers() => new(Db, User, TestServiceKit.NoOp<INotificationService>(), TestServiceKit.NoOp<IEmailService>(),
        Clock, NullLogger<OfferService>.Instance, Options.Create(new PaymentSettings()));

    private async Task<OfferDetailResponse> Submit(decimal? deposit, int? balanceDays)
    {
        ActAsSupplier();
        return await Offers().SubmitOfferAsync(_rfq.Id, new CreateOfferRequest(7, false, "", DateTimeOffset.UtcNow.AddDays(5), null, null,
            [new CreateOfferItemRequest(_itemId, 10m, 10)], deposit, "AllEgypt", [], 0m, balanceDays));
    }

    [Theory]
    [InlineData(0.0, null, 0.0, null)]       // all on delivery
    [InlineData(0.0, 14, 0.0, 14)]           // nothing upfront, everything 14 days after delivery
    [InlineData(30.0, 0, 30.0, 0)]           // 30 / 70 on delivery
    [InlineData(50.0, 7, 50.0, 7)]           // 50 / 50, balance a week after delivery
    [InlineData(100.0, 10, 100.0, null)]     // all upfront: no balance, so no timing
    [InlineData(null, 10, null, null)]   // older client with no plan: the platform default applies, no timing
    public async Task Plan_IsStored_AndTimingIsKeptOnlyWhenABalanceRemains(double? deposit, int? days, double? storedDeposit, int? storedDays)
    {
        var created = await Submit((decimal?)deposit, days);
        Db.ChangeTracker.Clear();
        var offer = Db.Offers.Single(o => o.Id == created.Id);
        Assert.Equal((decimal?)storedDeposit, offer.DepositPercent);
        Assert.Equal(storedDays, offer.BalanceDueDays);
        Assert.Equal(storedDays, created.Terms!.BalanceDueDays);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(366)]
    public async Task InvalidBalanceTiming_IsRejected_WithCode(int days)
    {
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Submit(30m, days));
        Assert.Contains(ErrorCodes.QuoteBalanceInvalid, ex.ErrorCodes.SelectMany(e => e.Value));
    }

    [Fact]
    public async Task Accept_CopiesThePlanIntoTheDeal_AndTheSnapshot()
    {
        var created = await Submit(30m, 14);
        ActAsBuyer();
        await Offers().AcceptOfferAsync(created.Id, new AcceptOfferRequest());
        Db.ChangeTracker.Clear();
        var deal = Db.Deals.Single(d => d.OfferId == created.Id);
        Assert.Equal(30m, deal.DepositPercent);
        Assert.Equal(14, deal.BalanceDueDays);
        Assert.Contains("\"BalanceDueDays\":14", deal.CommercialTermsSnapshotJson);
    }

    private Deal PlanDeal(decimal? deposit)
    {
        var deal = NewDeal();
        Db.Deals.Single(d => d.Id == deal.Id).DepositPercent = deposit;
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
        return deal;
    }

    private async Task ConfirmBoth(Guid dealId)
    {
        ActAsBuyer();
        await DealService().ConfirmDealAsync(dealId);
        ActAsSupplier();
        await DealService().ConfirmDealAsync(dealId);
    }

    [Fact]
    public async Task NoDeposit_SkipsTheDepositStep_WhenBothConfirmThePo()
    {
        var deal = PlanDeal(0m);
        await ConfirmBoth(deal.Id);
        var after = Reload(deal.Id);
        Assert.Equal(OrderStatus.DepositPaid, after.Status);
        var history = Db.OrderStatusHistory.Single(h => h.DealId == deal.Id && h.ToStatus == OrderStatus.DepositPaid);
        Assert.Equal("deposit.notRequired", history.Note);
        Assert.Equal(OrderActor.System, history.Actor);
        Assert.Null(PaymentReceiptService.NextReceiptKind(after)); // nothing to upload before delivery
    }

    [Theory]
    [InlineData(30.0)]
    [InlineData(100.0)]
    [InlineData(null)]
    public async Task WithADeposit_TheOrderStaysConfirmed_UntilTheReceiptIsConfirmed(double? deposit)
    {
        var deal = PlanDeal((decimal?)deposit);
        await ConfirmBoth(deal.Id);
        var after = Reload(deal.Id);
        Assert.Equal(OrderStatus.Confirmed, after.Status);
        Assert.Equal(ReceiptKind.Deposit, PaymentReceiptService.NextReceiptKind(after));
    }

    [Fact]
    public async Task NoDeposit_TheBuyerCanConfirmDeliveryRightAfterThePo()
    {
        var deal = PlanDeal(0m);
        await ConfirmBoth(deal.Id);
        ActAsBuyer();
        var delivered = await DealService().MarkDeliveredAsync(deal.Id);
        Assert.Equal("Delivered", delivered.Status);
        Assert.Equal(ReceiptKind.Balance, PaymentReceiptService.NextReceiptKind(Reload(deal.Id)));
    }

    [Fact]
    public void BalanceIsTheWholeTotal_WhenThereIsNoDeposit()
    {
        Assert.Equal(0m, PaymentReceiptService.ComputeDeposit(1000m, 0m));
        Assert.Equal(1000m, PaymentReceiptService.ComputeBalance(1000m, 0m));
        Assert.Equal(0m, new PaymentSettings { DepositPercent = 30m }.DepositPercentFor(0m));
    }
}
