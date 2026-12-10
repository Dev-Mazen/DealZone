using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Rfqs;
using Microsoft.EntityFrameworkCore;

namespace DealZone.IntegrationTests.Orders;

/// <summary>The RFQ form no longer asks for the exact address: the buyer gives it when confirming the purchase order.</summary>
public class RfqDealDeliveryAddressTests : OrderFlowTestBase
{
    private Deal NewRfqDeal(string rfqAddress)
    {
        var rfq = new Rfq
        {
            Id = Guid.NewGuid(), RfqNumber = "RFQ-T-" + Guid.NewGuid().ToString("N")[..6], BuyerCompanyId = Buyer.Id,
            Title = "Fabric", DeliveryGovernorate = "Cairo", DeliveryCity = "Cairo", DeliveryAddress = rfqAddress,
            ClosingDateUtc = Clock.UtcNow.AddDays(3), Status = RfqStatus.Closed,
        };
        Db.Rfqs.Add(rfq);
        var deal = new Deal
        {
            Id = Guid.NewGuid(), DealNumber = "DEAL-" + Guid.NewGuid().ToString("N")[..6], BuyerCompanyId = Buyer.Id,
            SupplierCompanyId = Supplier.Id, AgreedPrice = 1000m, Currency = "EGP", Status = OrderStatus.Confirmed, RfqId = rfq.Id,
        };
        Db.Deals.Add(deal);
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
        return deal;
    }

    private string StoredAddress(Guid dealId) => Db.Deals.AsNoTracking().Include(d => d.Rfq).Single(d => d.Id == dealId).Rfq!.DeliveryAddress;

    [Fact]
    public async Task Buyer_WithoutAddress_CannotConfirm_WhenTheRfqHasNone()
    {
        var deal = NewRfqDeal(string.Empty);
        ActAsBuyer();
        var ex = await Assert.ThrowsAsync<ValidationException>(() => DealService().ConfirmDealAsync(deal.Id));
        Assert.Equal(ErrorCodes.DealDeliveryAddressRequired, ex.ErrorCodes.Single().Value.Single());
        Assert.Null(Reload(deal.Id).ConfirmedByBuyerAtUtc);
    }

    [Fact]
    public async Task Buyer_GivesTheAddressWhenConfirming_ItIsStoredOnTheRfq()
    {
        var deal = NewRfqDeal(string.Empty);
        ActAsBuyer();
        await DealService().ConfirmDealAsync(deal.Id, default, "  12 Makram Ebeid, Nasr City ");
        Assert.NotNull(Reload(deal.Id).ConfirmedByBuyerAtUtc);
        Assert.Equal("12 Makram Ebeid, Nasr City", StoredAddress(deal.Id));
    }

    [Fact]
    public async Task Supplier_NeverNeedsTheAddress_AndCannotSetIt()
    {
        var deal = NewRfqDeal(string.Empty);
        ActAsSupplier();
        await DealService().ConfirmDealAsync(deal.Id, default, "attacker address");
        Assert.NotNull(Reload(deal.Id).ConfirmedBySupplierAtUtc);
        Assert.Equal(string.Empty, StoredAddress(deal.Id));
    }

    [Fact]
    public async Task OldRfqWithAnAddress_ConfirmsWithoutOne()
    {
        var deal = NewRfqDeal("Old address");
        ActAsBuyer();
        await DealService().ConfirmDealAsync(deal.Id);
        Assert.Equal("Old address", StoredAddress(deal.Id));
    }

    [Fact]
    public async Task TooLongAddress_IsRejected()
    {
        var deal = NewRfqDeal(string.Empty);
        ActAsBuyer();
        await Assert.ThrowsAsync<ValidationException>(() => DealService().ConfirmDealAsync(deal.Id, default, new string('x', 301)));
    }
}
