using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Purchasing.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Purchasing;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Privacy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DealZone.IntegrationTests.Orders;

/// <summary>
/// Item 12: "Order" creates a deal awaiting the supplier's confirmation; the supplier confirms or changes the price
/// (the buyer must accept), then the same PO flow as an RFQ deal. Agreed negotiations land in the same flow.
/// Contact details stay hidden in both paths until both parties confirm the PO.
/// </summary>
public class DirectOrderFlowTests : OrderFlowTestBase
{
    private readonly CatalogProduct _product;

    public DirectOrderFlowTests()
    {
        var category = new MaterialCategory { Id = Guid.NewGuid(), Code = MarketplaceCategories.Textiles, NameEn = "Textiles", NameAr = "منسوجات", IsActive = true };
        var unit = new UnitOfMeasure { Id = Guid.NewGuid(), Code = "m", NameAr = "متر", NameEn = "Metre", SymbolAr = "م", SymbolEn = "m" };
        _product = new CatalogProduct
        {
            Id = Guid.NewGuid(), CategoryId = category.Id, UnitId = unit.Id, SupplierCompanyId = Supplier.Id, NameAr = "قماش قطن", NameEn = "Cotton fabric",
            PricingMode = ProductPricingMode.Fixed, UnitPrice = 100m, AvailableQuantity = 500m, MinimumOrderQuantity = 10m, DeliveryLeadTimeDays = 5,
        };
        Db.MaterialCategories.Add(category);
        Db.UnitsOfMeasure.Add(unit);
        Db.CatalogProducts.Add(_product);
        Db.CompanyContactDetails.Add(new CompanyContactDetails { CompanyId = Buyer.Id, CorporatePhone = "+201011111111", AddressLine1 = "12 Makram Ebeid" });
        Db.CompanyContactDetails.Add(new CompanyContactDetails { CompanyId = Supplier.Id, CorporatePhone = "+201022222222", AddressLine1 = "Hall 4" });
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
    }

    private PurchasingService Purchasing() => new(Db, User, Clock, TestServiceKit.NoOp<INotificationService>(),
        Options.Create(new PricingSettings { VatRate = 0.14m }), NullLogger<PurchasingService>.Instance);

    private NegotiationService Negotiations() => new(Db, User, Clock, TestServiceKit.NoOp<INotificationService>(), NullLogger<NegotiationService>.Instance);

    private async Task<Guid> PlaceOrder(decimal qty = 20m)
    {
        ActAsBuyer();
        var r = await Purchasing().CreateDirectPurchaseAsync(new CreateDirectPurchaseRequest(_product.Id, qty, "Gate 2", "Plain weave please"));
        Assert.NotNull(r.DealId);
        return r.DealId!.Value;
    }

    private async Task AssertContactsHidden(Guid dealId)
    {
        ActAsBuyer();
        var c = (await DealService().GetDealByIdAsync(dealId)).Contacts!;
        Assert.False(c.Unlocked);
        Assert.Null(c.Supplier.Mobile);
        Assert.Null(c.Supplier.Address);
        ActAsSupplier();
        var s = (await DealService().GetDealByIdAsync(dealId)).Contacts!;
        Assert.Null(s.Buyer.Mobile);
        Assert.Null(s.Buyer.Address);
    }

    private async Task BothConfirmPo(Guid dealId)
    {
        ActAsBuyer();
        await DealService().ConfirmDealAsync(dealId);
        ActAsSupplier();
        await DealService().ConfirmDealAsync(dealId);
    }

    [Fact]
    public async Task Order_CreatesDealAwaitingSupplier_WithNoPoAndHiddenContacts()
    {
        var dealId = await PlaceOrder();

        var deal = Reload(dealId);
        Assert.Equal(OrderStatus.AwaitingQuotes, deal.Status);
        Assert.Equal(DealSource.DirectPurchase, deal.Source);
        Assert.Equal(2280m, deal.AgreedPrice); // 20 x 100 + 14% VAT
        Assert.Equal(480m, Db.CatalogProducts.Single(p => p.Id == _product.Id).AvailableQuantity); // reserved

        // Nobody can confirm the PO before the supplier confirms the order.
        ActAsBuyer();
        await Assert.ThrowsAnyAsync<Exception>(() => DealService().ConfirmDealAsync(dealId));
        await AssertContactsHidden(dealId);
    }

    [Fact]
    public async Task SupplierConfirmsAsListed_ThenSamePoFlow_UnlocksContactsOnlyAfterBothConfirm()
    {
        var dealId = await PlaceOrder();

        ActAsSupplier();
        var r = await Purchasing().RespondToOrderAsync(dealId, new SupplierOrderResponseRequest(Note: "Ready in stock"));
        Assert.Equal("Confirmed", r.OrderStatus);
        Assert.Equal(OrderStatus.Confirmed, Reload(dealId).Status);
        Assert.Equal(DirectPurchaseStatus.Confirmed, Db.DirectPurchases.Single(p => p.Id == r.Id).Status);

        await AssertContactsHidden(dealId); // confirmed order, PO not yet confirmed by both

        await BothConfirmPo(dealId);
        ActAsBuyer();
        var c = (await DealService().GetDealByIdAsync(dealId)).Contacts!;
        Assert.True(c.Unlocked);
        Assert.Equal("+201022222222", c.Supplier.Mobile);
    }

    [Fact]
    public async Task SupplierChangesPrice_BuyerMustAccept_ThenConfirmed()
    {
        var dealId = await PlaceOrder();

        ActAsSupplier();
        var r = await Purchasing().RespondToOrderAsync(dealId, new SupplierOrderResponseRequest(110.5m, "Cotton went up"));
        Assert.Equal("QuotesReceived", r.OrderStatus);
        Assert.Equal(100m, r.ListedUnitPrice);
        Assert.Equal(110.5m, r.UnitPrice);
        var deal = Reload(dealId);
        Assert.Equal(OrderStatus.QuotesReceived, deal.Status);
        Assert.Equal(2519.4m, deal.AgreedPrice); // 20 x 110.5 = 2210 + 14% = 2519.40
        Assert.Contains("110.5", deal.CommercialTermsSnapshotJson);

        // The supplier cannot accept on the buyer's behalf, and the PO is still blocked.
        await Assert.ThrowsAsync<ForbiddenException>(() => Purchasing().AcceptRevisedPriceAsync(dealId));
        await AssertContactsHidden(dealId);

        ActAsBuyer();
        var accepted = await Purchasing().AcceptRevisedPriceAsync(dealId);
        Assert.Equal("Confirmed", accepted.OrderStatus);
        var detail = await DealService().GetDealByIdAsync(dealId);
        Assert.Equal(100m, detail.DirectOrder!.ListedUnitPrice);
        Assert.Equal(110.5m, detail.DirectOrder.UnitPrice);
        Assert.Equal("Cotton went up", detail.DirectOrder.SupplierNote);
    }

    [Fact]
    public async Task SupplierDeclines_CancelsAndReturnsStock()
    {
        var dealId = await PlaceOrder(qty: 30m);

        ActAsSupplier();
        await Purchasing().DeclineOrderAsync(dealId, new DeclineDirectOrderRequest("Out of this colour"));

        var deal = Reload(dealId);
        Assert.Equal(OrderStatus.Cancelled, deal.Status);
        Assert.Equal("Out of this colour", deal.CancellationReason);
        Assert.Equal(500m, Db.CatalogProducts.Single(p => p.Id == _product.Id).AvailableQuantity);
    }

    [Fact]
    public async Task BuyerRejectsNewPrice_Cancels()
    {
        var dealId = await PlaceOrder();
        ActAsSupplier();
        await Purchasing().RespondToOrderAsync(dealId, new SupplierOrderResponseRequest(150m));

        ActAsBuyer();
        await Purchasing().DeclineOrderAsync(dealId, new DeclineDirectOrderRequest("Too expensive"));
        Assert.Equal(OrderStatus.Cancelled, Reload(dealId).Status);
    }

    [Fact]
    public async Task WrongPartyOrWrongStep_IsRejected()
    {
        var dealId = await PlaceOrder();

        ActAsBuyer(); // the buyer cannot confirm on the supplier's behalf
        await Assert.ThrowsAsync<ForbiddenException>(() => Purchasing().RespondToOrderAsync(dealId, new SupplierOrderResponseRequest()));
        var noPrice = await Assert.ThrowsAsync<ConflictException>(() => Purchasing().AcceptRevisedPriceAsync(dealId)); // no new price yet
        Assert.Equal(ErrorCodes.DirectOrderNotAwaitingBuyer, noPrice.Data[ErrorCodes.DataKey]);

        ActAsOutsider();
        await Assert.ThrowsAsync<ForbiddenException>(() => Purchasing().DeclineOrderAsync(dealId, new DeclineDirectOrderRequest("nope nope")));

        ActAsSupplier();
        await Purchasing().RespondToOrderAsync(dealId, new SupplierOrderResponseRequest());
        var twice = await Assert.ThrowsAsync<ConflictException>(() => Purchasing().RespondToOrderAsync(dealId, new SupplierOrderResponseRequest(90m)));
        Assert.Equal(ErrorCodes.DirectOrderNotAwaitingSupplier, twice.Data[ErrorCodes.DataKey]);
    }

    [Theory]
    [InlineData("call me 01012345678")]
    [InlineData("sales@weaver.com")]
    public async Task SupplierNote_WithContactDetails_IsRejected(string note)
    {
        var dealId = await PlaceOrder();
        ActAsSupplier();
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Purchasing().RespondToOrderAsync(dealId, new SupplierOrderResponseRequest(Note: note)));
        Assert.Contains(ErrorCodes.NegotiationNoteContact, ex.ErrorCodes.SelectMany(e => e.Value));
        Assert.Equal(OrderStatus.AwaitingQuotes, Reload(dealId).Status);
    }

    [Fact]
    public void OrderNotes_UseTheContactFilter()
    {
        var v = new DealZone.Application.Purchasing.Validators.CreateDirectPurchaseRequestValidator();
        Assert.False(v.Validate(new CreateDirectPurchaseRequest(_product.Id, 20, Notes: "WhatsApp wa.me/201000000000")).IsValid);
        Assert.True(v.Validate(new CreateDirectPurchaseRequest(_product.Id, 20, Notes: "Plain weave")).IsValid);
    }

    [Fact]
    public async Task FixedPriceProduct_CannotBeNegotiated()
    {
        ActAsBuyer();
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            Negotiations().CreateNegotiationAsync(new CreateProductNegotiationRequest(_product.Id, 95m, 20m)));
        Assert.Equal(ErrorCodes.NegotiationNotNegotiable, ex.GetCode());
    }

    [Fact]
    public async Task AgreedNegotiation_EntersTheSamePoFlow_WithContactsHiddenUntilBothConfirm()
    {
        Db.CatalogProducts.Single(p => p.Id == _product.Id).PricingMode = ProductPricingMode.Negotiable;
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
        ActAsBuyer();
        var n = await Negotiations().CreateNegotiationAsync(new CreateProductNegotiationRequest(_product.Id, 95m, 20m));
        ActAsSupplier();
        var accepted = await Negotiations().AcceptNegotiationAsync(n.Id);

        var deal = Db.Deals.AsNoTracking().Single(d => d.ProductNegotiationId == n.Id);
        Assert.Equal(DealSource.ProductNegotiation, deal.Source);
        Assert.Equal(OrderStatus.Confirmed, deal.Status);
        await AssertContactsHidden(deal.Id);

        await BothConfirmPo(deal.Id);
        ActAsSupplier();
        var c = (await DealService().GetDealByIdAsync(deal.Id)).Contacts!;
        Assert.True(c.Unlocked);
        Assert.Equal("+201011111111", c.Buyer.Mobile);
        Assert.NotNull(accepted);
    }

    [Fact]
    public void TransitionTable_AllowsOnlyTheDirectOrderSteps()
    {
        Assert.True(OrderStatusTransitions.IsAllowed(OrderStatus.AwaitingQuotes, OrderStatus.Confirmed, OrderActor.Supplier));
        Assert.False(OrderStatusTransitions.IsAllowed(OrderStatus.AwaitingQuotes, OrderStatus.Confirmed, OrderActor.Buyer));
        Assert.True(OrderStatusTransitions.IsAllowed(OrderStatus.AwaitingQuotes, OrderStatus.QuotesReceived, OrderActor.Supplier));
        Assert.True(OrderStatusTransitions.IsAllowed(OrderStatus.QuotesReceived, OrderStatus.Confirmed, OrderActor.Buyer));
        Assert.False(OrderStatusTransitions.IsAllowed(OrderStatus.QuotesReceived, OrderStatus.Confirmed, OrderActor.Supplier));
        Assert.False(OrderStatusTransitions.IsAllowed(OrderStatus.AwaitingQuotes, OrderStatus.DepositPaid, OrderActor.Supplier));
        Assert.False(OrderStatusTransitions.IsAllowed(OrderStatus.AwaitingQuotes, OrderStatus.Disputed, OrderActor.Buyer)); // disputes only after Confirmed
    }
}
