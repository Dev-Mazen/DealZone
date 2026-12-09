using DealZone.Application.Deals.DTOs;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;

namespace DealZone.IntegrationTests.Orders;

/// <summary>DealService on the unified statuses: PO confirmation by both, 409 outside the table, history rows.</summary>
public class DealStatusFlowTests : OrderFlowTestBase
{
    [Fact]
    public async Task BothPartiesConfirmPurchaseOrder_StatusStaysConfirmed_HistoryRecordsBoth()
    {
        var deal = NewDeal();
        ActAsBuyer();
        var afterBuyer = await DealService().ConfirmDealAsync(deal.Id);
        Assert.False(afterBuyer.PurchaseOrderConfirmed);

        ActAsSupplier();
        var afterSupplier = await DealService().ConfirmDealAsync(deal.Id);
        Assert.True(afterSupplier.PurchaseOrderConfirmed);
        Assert.Equal("Confirmed", afterSupplier.Status);

        var notes = Db.OrderStatusHistory.Where(h => h.DealId == deal.Id).Select(h => h.Note).ToList();
        Assert.Contains("po.confirmedByBuyer", notes);
        Assert.Contains("po.confirmedBySupplier", notes);
    }

    [Fact]
    public async Task ConfirmingTwice_Returns409()
    {
        var deal = NewDeal();
        ActAsBuyer();
        await DealService().ConfirmDealAsync(deal.Id);
        var ex = await Assert.ThrowsAsync<ConflictException>(() => DealService().ConfirmDealAsync(deal.Id));
        Assert.Equal("order.alreadyConfirmed", ex.GetCode());
    }

    [Fact]
    public async Task MarkDelivered_BeforeDeposit_Returns409()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        ActAsBuyer();
        var ex = await Assert.ThrowsAsync<ConflictException>(() => DealService().MarkDeliveredAsync(deal.Id));
        Assert.Equal(OrderStatusTransitions.InvalidTransitionCode, ex.GetCode());
    }

    [Fact]
    public async Task MarkDelivered_BySupplier_IsForbidden_ByBuyer_Works()
    {
        var deal = NewDeal(OrderStatus.DepositPaid, poConfirmed: true);
        ActAsSupplier();
        await Assert.ThrowsAsync<ForbiddenException>(() => DealService().MarkDeliveredAsync(deal.Id));

        ActAsBuyer();
        var dto = await DealService().MarkDeliveredAsync(deal.Id);
        Assert.Equal("Delivered", dto.Status);
        var h = Db.OrderStatusHistory.Single(x => x.DealId == deal.Id && x.ToStatus == OrderStatus.Delivered);
        Assert.Equal(OrderStatus.DepositPaid, h.FromStatus);
        Assert.Equal(BuyerUserId, h.ChangedByUserId);
        Assert.Equal(OrderActor.Buyer, h.Actor);
    }

    [Fact]
    public async Task StartDeal_IsObsolete_Returns409()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        ActAsSupplier();
        await Assert.ThrowsAsync<ConflictException>(() => DealService().StartDealAsync(deal.Id));
    }

    [Fact]
    public async Task Cancel_AfterDelivery_ByParty_Returns409()
    {
        var deal = NewDeal(OrderStatus.Delivered, poConfirmed: true);
        ActAsBuyer();
        var ex = await Assert.ThrowsAsync<ConflictException>(() => DealService().CancelDealAsync(deal.Id, new CancelDealRequest("changed our mind about it")));
        Assert.Equal(OrderStatusTransitions.InvalidTransitionCode, ex.GetCode());
    }

    [Fact]
    public async Task Cancel_BeforePoConfirmed_IsUnilateral()
    {
        var deal = NewDeal();
        ActAsSupplier();
        var dto = await DealService().CancelDealAsync(deal.Id, new CancelDealRequest("stock no longer available"));
        Assert.Equal("Cancelled", dto.Status);
    }

    [Fact]
    public async Task Legacy_OnlyAdminCanMoveIt()
    {
        var deal = NewDeal(OrderStatus.Legacy, poConfirmed: true);
        ActAsAdmin();
        var dto = await DealService().AdminChangeStatusAsync(deal.Id, OrderStatus.DepositPaid, "checked receipt by phone");
        Assert.Equal("DepositPaid", dto.Status);

        await Assert.ThrowsAsync<ConflictException>(() => DealService().AdminChangeStatusAsync(deal.Id, OrderStatus.Rated, null));

        ActAsSupplier();
        await Assert.ThrowsAsync<ForbiddenException>(() => DealService().AdminChangeStatusAsync(deal.Id, OrderStatus.Delivered, null));
    }

    [Fact]
    public async Task Outsider_CannotConfirmSomeoneElsesOrder()
    {
        var deal = NewDeal();
        ActAsOutsider();
        await Assert.ThrowsAsync<ForbiddenException>(() => DealService().ConfirmDealAsync(deal.Id));
    }
}
