using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Offers.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Offers;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Privacy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DealZone.IntegrationTests.Orders;

/// <summary>Item 13: deposit %, delivery scope / governorates / cost on the quote, the comparison data, and the deal snapshot.</summary>
public class QuoteTermsTests : OrderFlowTestBase
{
    private readonly Rfq _rfq;
    private readonly Guid _itemId = Guid.NewGuid();

    public QuoteTermsTests()
    {
        var category = new MaterialCategory { Id = Guid.NewGuid(), Code = "TEXTILES", NameEn = "Textiles", NameAr = "منسوجات", IsActive = true };
        _rfq = new Rfq
        {
            Id = Guid.NewGuid(), RfqNumber = "RFQ-T1", Title = "Cotton", BuyerCompanyId = Buyer.Id, Status = RfqStatus.Published,
            DeliveryGovernorate = "Cairo", DeliveryGovernorateCode = "cairo", DeliveryCity = "Nasr City", DeliveryAddress = "x",
            TargetCategoryId = category.Id, ClosingDateUtc = Clock.UtcNow.AddDays(10), PublishedAtUtc = Clock.UtcNow,
        };
        _rfq.Items.Add(new RfqItem { Id = _itemId, CategoryId = category.Id, MaterialName = "Cotton", Quantity = 10, Unit = MaterialUnit.Kilogram, LineNumber = 1 });
        Db.MaterialCategories.Add(category);
        Db.Rfqs.Add(_rfq);
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
    }

    private OfferService Offers(decimal defaultDeposit = 30m) => new(Db, User, TestServiceKit.NoOp<INotificationService>(), TestServiceKit.NoOp<IEmailService>(),
        Clock, NullLogger<OfferService>.Instance, Options.Create(new PaymentSettings { DepositPercent = defaultDeposit }));

    private CreateOfferRequest Request(decimal price = 12.75m, decimal? deposit = null, string? scope = "SelectedGovernorates",
        IReadOnlyList<string>? codes = null, decimal? cost = 150m, string? notes = null) =>
        new(7, false, "", DateTimeOffset.UtcNow.AddDays(5), null, notes, [new CreateOfferItemRequest(_itemId, price, 10)],
            deposit, scope, codes ?? ["cairo", "giza"], cost);

    private async Task<OfferDetailResponse> Submit(CreateOfferRequest request)
    {
        ActAsSupplier();
        return await Offers().SubmitOfferAsync(_rfq.Id, request);
    }

    [Fact]
    public async Task Submit_StoresDepositScopeGovernoratesAndCost_WithDecimalPrice()
    {
        var created = await Submit(Request(deposit: 40m));

        Db.ChangeTracker.Clear();
        var offer = Db.Offers.Include(o => o.DeliveryGovernorates).Single(o => o.Id == created.Id);
        Assert.Equal(127.5m, offer.TotalAmount); // 12.75 x 10
        Assert.Equal(40m, offer.DepositPercent);
        Assert.Equal(DeliveryScope.SelectedGovernorates, offer.DeliveryScope);
        Assert.Equal(150m, offer.DeliveryCost);
        Assert.False(offer.ShippingIncluded);
        Assert.Equal(["cairo", "giza"], offer.DeliveryGovernorates.Select(g => g.GovernorateCode).OrderBy(c => c));
    }

    [Fact]
    public async Task Submit_GovernorateNamesInArabicOrEnglish_AreStoredAsCodes()
    {
        var created = await Submit(Request(codes: ["القاهرة", "Giza", "cairo"]));
        Db.ChangeTracker.Clear();
        Assert.Equal(["cairo", "giza"], Db.OfferDeliveryGovernorates.Where(g => g.OfferId == created.Id).Select(g => g.GovernorateCode).OrderBy(c => c));
    }

    [Fact]
    public async Task Pickup_ForcesDeliveryCostZero_AndNeedsNoGovernorates()
    {
        var created = await Submit(Request(scope: "WarehousePickup", codes: [], cost: 999m));
        Db.ChangeTracker.Clear();
        var offer = Db.Offers.Single(o => o.Id == created.Id);
        Assert.Equal(0m, offer.DeliveryCost);
        Assert.False(offer.ShippingIncluded);
        Assert.False(created.Terms!.DeliversToBuyer);
    }

    [Theory]
    [InlineData(null, ErrorCodes.QuoteDeliveryScopeRequired)]
    [InlineData("Teleport", ErrorCodes.QuoteDeliveryScopeRequired)]
    public async Task MissingOrUnknownScope_IsRejectedWithCode(string? scope, string code)
    {
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Submit(Request(scope: scope)));
        Assert.Contains(code, ex.ErrorCodes.SelectMany(e => e.Value));
    }

    [Fact]
    public async Task SelectedScope_WithoutGovernorates_OrWithUnknownOne_IsRejected()
    {
        var none = await Assert.ThrowsAsync<ValidationException>(() => Submit(Request(codes: Array.Empty<string>())));
        Assert.Contains(ErrorCodes.QuoteDeliveryGovernoratesRequired, none.ErrorCodes.SelectMany(e => e.Value));
        var unknown = await Assert.ThrowsAsync<ValidationException>(() => Submit(Request(codes: ["Paris"])));
        Assert.Contains(ErrorCodes.GovernorateInvalid, unknown.ErrorCodes.SelectMany(e => e.Value));
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(101)]
    [InlineData(12.345)]
    public async Task InvalidDeposit_IsRejected(double deposit)
    {
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Submit(Request(deposit: (decimal)deposit)));
        Assert.Contains(ErrorCodes.QuoteDepositInvalid, ex.ErrorCodes.SelectMany(e => e.Value));
    }

    [Fact]
    public async Task DeliveredScope_WithoutCost_IsRejected()
    {
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Submit(Request(scope: "AllEgypt", cost: null)));
        Assert.Contains(ErrorCodes.QuoteDeliveryCostInvalid, ex.ErrorCodes.SelectMany(e => e.Value));
    }

    [Fact]
    public async Task Comparison_ShowsTerms_DeliversToBuyer_AndDefaultDeposit()
    {
        await Submit(Request(codes: ["alexandria"], cost: 50m));
        ActAsBuyer();
        var list = await Offers(defaultDeposit: 25m).GetOffersForRfqAsync(_rfq.Id);

        var terms = Assert.Single(list).Terms!;
        Assert.False(terms.DeliversToBuyer); // buyer is in Cairo
        Assert.Null(terms.DepositPercent);
        Assert.Equal(25m, terms.EffectiveDepositPercent); // platform default when the quote has none
        Assert.Equal(127.5m, terms.ItemsTotal);
        Assert.Equal(177.5m, terms.GrandTotal);
        Assert.Equal("الإسكندرية", Assert.Single(terms.DeliveryGovernorates).NameAr);
        Assert.NotNull(list[0].Supplier);
        Assert.True(list[0].Supplier!.IsVerified);
    }

    [Fact]
    public async Task Accept_CopiesDepositAndDeliveryIntoTheDeal_AndAgreedPriceIncludesDelivery()
    {
        var created = await Submit(Request(deposit: 50m, scope: "AllEgypt", codes: [], cost: 200m));
        ActAsBuyer();
        await Offers().AcceptOfferAsync(created.Id, new AcceptOfferRequest());

        Db.ChangeTracker.Clear();
        var deal = Db.Deals.Single(d => d.OfferId == created.Id);
        Assert.Equal(50m, deal.DepositPercent);
        Assert.Equal(327.5m, deal.AgreedPrice); // 127.5 items + 200 delivery
        Assert.Contains("\"DeliveryScope\":\"AllEgypt\"", deal.CommercialTermsSnapshotJson);
        Assert.Contains("\"DeliveryCost\":200", deal.CommercialTermsSnapshotJson);
    }

    [Theory]
    [InlineData(null, 30)]
    [InlineData(45.5, 45.5)]
    public void DepositPercentFor_UsesTheQuoteValue_ElseTheDefault(double? quote, double expected)
    {
        Assert.Equal((decimal)expected, new PaymentSettings { DepositPercent = 30m }.DepositPercentFor((decimal?)quote));
    }

    [Fact]
    public void Validator_RejectsContactDetailsInNotes_AndPricesWithThreeDecimals()
    {
        var validator = new DealZone.Application.Offers.Validators.CreateOfferRequestValidator();
        Assert.Contains(validator.Validate(Request(notes: "call 01012345678")).Errors, e => e.ErrorCode == ErrorCodes.NegotiationNoteContact);
        Assert.Contains(validator.Validate(Request(price: 1.234m)).Errors, e => e.ErrorCode == ErrorCodes.QuotePriceDecimals);
        Assert.True(validator.Validate(Request()).IsValid);
    }
}
