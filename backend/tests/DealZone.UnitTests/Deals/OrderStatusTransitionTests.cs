using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using Xunit;

namespace DealZone.UnitTests.Deals;

/// <summary>The single transition table: allowed moves, who may make them, history, and 409 on anything else.</summary>
public class OrderStatusTransitionTests
{
    private static Deal NewDeal(OrderStatus status = OrderStatus.Confirmed) => new()
    {
        DealNumber = "DZ-T", BuyerCompanyId = Guid.NewGuid(), SupplierCompanyId = Guid.NewGuid(), AgreedPrice = 100, Status = status,
    };

    [Theory]
    [InlineData(OrderStatus.Confirmed, OrderStatus.DepositPaid, OrderActor.Supplier)]
    [InlineData(OrderStatus.DepositPaid, OrderStatus.Delivered, OrderActor.Buyer)]
    [InlineData(OrderStatus.Delivered, OrderStatus.Completed, OrderActor.Supplier)]
    [InlineData(OrderStatus.Completed, OrderStatus.Rated, OrderActor.System)]
    [InlineData(OrderStatus.Confirmed, OrderStatus.Cancelled, OrderActor.Buyer)]
    [InlineData(OrderStatus.Delivered, OrderStatus.Disputed, OrderActor.Supplier)]
    [InlineData(OrderStatus.Disputed, OrderStatus.Cancelled, OrderActor.Admin)]
    [InlineData(OrderStatus.Legacy, OrderStatus.DepositPaid, OrderActor.Admin)]
    public void AllowedTransitions(OrderStatus from, OrderStatus to, OrderActor actor) =>
        Assert.True(OrderStatusTransitions.IsAllowed(from, to, actor));

    [Theory]
    [InlineData(OrderStatus.Confirmed, OrderStatus.DepositPaid, OrderActor.Buyer)]      // buyer cannot confirm their own deposit
    [InlineData(OrderStatus.DepositPaid, OrderStatus.Delivered, OrderActor.Supplier)]   // only the buyer confirms receipt
    [InlineData(OrderStatus.Delivered, OrderStatus.Completed, OrderActor.Buyer)]
    [InlineData(OrderStatus.Confirmed, OrderStatus.Completed, OrderActor.Admin)]        // no skipping steps
    [InlineData(OrderStatus.Completed, OrderStatus.Cancelled, OrderActor.Buyer)]
    [InlineData(OrderStatus.Cancelled, OrderStatus.Confirmed, OrderActor.Admin)]
    [InlineData(OrderStatus.Legacy, OrderStatus.DepositPaid, OrderActor.Supplier)]      // only an admin moves Legacy rows
    [InlineData(OrderStatus.Delivered, OrderStatus.Cancelled, OrderActor.Buyer)]
    [InlineData(OrderStatus.Completed, OrderStatus.Rated, OrderActor.Buyer)]
    [InlineData(OrderStatus.Confirmed, OrderStatus.DepositPaid, OrderActor.None)]
    public void ForbiddenTransitions_Throw409Code(OrderStatus from, OrderStatus to, OrderActor actor)
    {
        Assert.False(OrderStatusTransitions.IsAllowed(from, to, actor));
        var deal = NewDeal(from);
        var ex = Assert.Throws<ConflictException>(() => deal.TransitionTo(to, actor, null, DateTimeOffset.UtcNow));
        Assert.Equal(OrderStatusTransitions.InvalidTransitionCode, ex.GetCode());
        Assert.Equal(from, deal.Status);
        Assert.Empty(deal.StatusHistory);
    }

    [Fact]
    public void FullHappyPath_WritesOneHistoryRowPerStep()
    {
        var deal = NewDeal();
        var user = Guid.NewGuid();
        var t = DateTimeOffset.UtcNow;
        deal.RecordCreated(user, t);
        deal.TransitionTo(OrderStatus.DepositPaid, OrderActor.Supplier, user, t.AddMinutes(1));
        deal.TransitionTo(OrderStatus.Delivered, OrderActor.Buyer, user, t.AddMinutes(2));
        deal.TransitionTo(OrderStatus.Completed, OrderActor.Supplier, user, t.AddMinutes(3));
        deal.TransitionTo(OrderStatus.Rated, OrderActor.System, null, t.AddMinutes(4));

        Assert.Equal(OrderStatus.Rated, deal.Status);
        Assert.Equal(
            new OrderStatus?[] { null, OrderStatus.Confirmed, OrderStatus.DepositPaid, OrderStatus.Delivered, OrderStatus.Completed },
            deal.StatusHistory.Select(h => h.FromStatus).ToArray());
        Assert.All(deal.StatusHistory.Take(4), h => Assert.Equal(user, h.ChangedByUserId));
    }

    [Fact]
    public void Dispute_KeepsPreviousStatus_AndAdminResumesToIt()
    {
        var deal = NewDeal(OrderStatus.DepositPaid);
        deal.TransitionTo(OrderStatus.Disputed, OrderActor.Buyer, null, DateTimeOffset.UtcNow);
        Assert.Equal(OrderStatus.DepositPaid, deal.PreviousStatus);

        Assert.Throws<ConflictException>(() => deal.TransitionTo(OrderStatus.DepositPaid, OrderActor.Buyer, null, DateTimeOffset.UtcNow));
        deal.TransitionTo(OrderStatus.DepositPaid, OrderActor.Admin, null, DateTimeOffset.UtcNow);
        Assert.Equal(OrderStatus.DepositPaid, deal.Status);
        Assert.Null(deal.PreviousStatus);
    }

    [Theory]
    [InlineData(OrderStatus.AwaitingQuotes)]
    [InlineData(OrderStatus.Cancelled)]
    [InlineData(OrderStatus.Rated)]
    public void DisputeNotAllowedBeforeConfirmationOrAfterClose(OrderStatus status) =>
        Assert.False(OrderStatusTransitions.IsAllowed(status, OrderStatus.Disputed, OrderActor.Buyer));

    [Fact]
    public void PurchaseOrderConfirmed_NeedsBothParties()
    {
        var deal = NewDeal();
        deal.ConfirmedByBuyerAtUtc = DateTimeOffset.UtcNow;
        Assert.False(deal.IsPurchaseOrderConfirmed);
        deal.ConfirmedBySupplierAtUtc = DateTimeOffset.UtcNow;
        Assert.True(deal.IsPurchaseOrderConfirmed);
    }

    [Fact]
    public void EnumValues_AreStable_ForTheMigrationMapping()
    {
        Assert.Equal(30, (int)OrderStatus.Confirmed);
        Assert.Equal(99, (int)OrderStatus.Legacy);
        Assert.Equal(new[] { 10, 20, 30, 40, 50, 60, 70, 80, 90, 99 }, Enum.GetValues<OrderStatus>().Select(v => (int)v).ToArray());
    }
}
