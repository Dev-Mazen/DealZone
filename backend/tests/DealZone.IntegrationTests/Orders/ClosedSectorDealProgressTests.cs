using DealZone.Application.Deals.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Deals;
using DealZone.Domain.Rfqs;
using Microsoft.EntityFrameworkCore;

namespace DealZone.IntegrationTests.Orders;

/// <summary>
/// Decision: closing a sector never stops a deal whose purchase order is already confirmed. Confirmation, delivery
/// and disputes keep working after the sector it belongs to is closed (only NEW deals are refused).
/// </summary>
public class ClosedSectorDealProgressTests : OrderFlowTestBase
{
    private Guid InClosedSector(Deal deal)
    {
        var metals = new MaterialCategory { Id = Guid.NewGuid(), Code = "METALS", NameAr = "معادن", NameEn = "Metals", IsOpen = false, IsActive = true };
        var rfq = new Rfq
        {
            Id = Guid.NewGuid(), RfqNumber = "RFQ-C-1", BuyerCompanyId = Buyer.Id, Title = "Rebar", Status = RfqStatus.Closed,
            ClosingDateUtc = Clock.UtcNow, DeliveryGovernorate = "Giza", DeliveryCity = "Giza", DeliveryAddress = "x",
        };
        Db.MaterialCategories.Add(metals);
        Db.Rfqs.Add(rfq);
        Db.RfqItems.Add(new RfqItem { Id = Guid.NewGuid(), RfqId = rfq.Id, CategoryId = metals.Id, MaterialName = "Rebar", Quantity = 1, LineNumber = 1 });
        Db.Deals.Single(d => d.Id == deal.Id).RfqId = rfq.Id;
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
        Assert.False(Db.MaterialCategories.Single(c => c.Id == metals.Id).IsOpen);
        return metals.Id;
    }

    [Fact]
    public async Task BothPartiesCanStillConfirmThePurchaseOrder_WhenItsSectorIsClosed()
    {
        var deal = NewDeal();
        InClosedSector(deal);

        ActAsBuyer();
        await DealService().ConfirmDealAsync(deal.Id);
        ActAsSupplier();
        var confirmed = await DealService().ConfirmDealAsync(deal.Id);

        Assert.True(confirmed.PurchaseOrderConfirmed);
    }

    [Fact]
    public async Task ConfirmedDeal_StillDelivers_AndCanStillBeDisputed_WhenItsSectorIsClosed()
    {
        var deal = NewDeal(OrderStatus.DepositPaid, poConfirmed: true);
        InClosedSector(deal);

        ActAsBuyer();
        var delivered = await DealService().MarkDeliveredAsync(deal.Id);
        Assert.Equal("Delivered", delivered.Status);

        var disputed = NewDeal(OrderStatus.DepositPaid, poConfirmed: true);
        InClosedSector(disputed);
        ActAsBuyer();
        var dispute = await DealService().OpenDisputeAsync(disputed.Id, new CreateDisputeRequest(DisputeCategory.QualityDefect, "The goods do not match the agreed specification."));
        Assert.NotEqual(Guid.Empty, dispute.Id);
        Assert.Equal(OrderStatus.Disputed, Reload(disputed.Id).Status);
    }
}
