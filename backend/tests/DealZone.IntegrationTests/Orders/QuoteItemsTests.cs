using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Offers.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Privacy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DealZone.IntegrationTests.Orders;

/// <summary>Round two C: the supplier can offer less than the requested quantity, and flag a per-item alternative.</summary>
public class QuoteItemsTests : OrderFlowTestBase
{
    private readonly Rfq _rfq;
    private readonly Guid _itemId = Guid.NewGuid();

    public QuoteItemsTests()
    {
        var category = new MaterialCategory { Id = Guid.NewGuid(), Code = "TEXTILES", NameEn = "Textiles", NameAr = "منسوجات", IsActive = true };
        _rfq = new Rfq
        {
            Id = Guid.NewGuid(), RfqNumber = "RFQ-T2", Title = "Cotton", BuyerCompanyId = Buyer.Id, Status = RfqStatus.Published,
            DeliveryGovernorate = "Cairo", DeliveryGovernorateCode = "cairo", DeliveryCity = "Nasr City", DeliveryAddress = "x",
            TargetCategoryId = category.Id, ClosingDateUtc = Clock.UtcNow.AddDays(10), PublishedAtUtc = Clock.UtcNow,
        };
        _rfq.Items.Add(new RfqItem { Id = _itemId, CategoryId = category.Id, MaterialName = "Cotton", Quantity = 10, Unit = MaterialUnit.Kilogram, LineNumber = 1,
            SpecValuesJson = "{\"gsm\":\"150\"}" });
        Db.MaterialCategories.Add(category);
        Db.Rfqs.Add(_rfq);
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
    }

    private OfferService Offers() => new(Db, User, TestServiceKit.NoOp<INotificationService>(), TestServiceKit.NoOp<IEmailService>(),
        Clock, NullLogger<OfferService>.Instance, Options.Create(new PaymentSettings()));

    private async Task<OfferDetailResponse> Submit(CreateOfferItemRequest item)
    {
        ActAsSupplier();
        return await Offers().SubmitOfferAsync(_rfq.Id,
            new CreateOfferRequest(7, false, "", DateTimeOffset.UtcNow.AddDays(5), null, null, [item], 30m, "AllEgypt", [], 0m));
    }

    private static void AssertCode(ValidationException ex, string code) => Assert.Contains(code, ex.ErrorCodes.SelectMany(e => e.Value));

    [Fact]
    public async Task PartialQuantity_IsAccepted_AndPricedByTheOfferedQuantity()
    {
        var created = await Submit(new CreateOfferItemRequest(_itemId, 20m, 4));
        Assert.Equal(80m, created.TotalAmount);
        Assert.Equal(4m, Assert.Single(created.Items).OfferedQuantity);
        Assert.False(created.Items[0].IsAlternative);
    }

    [Fact]
    public async Task MoreThanRequested_IsRejected_WithCode()
    {
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Submit(new CreateOfferItemRequest(_itemId, 20m, 10.5m)));
        AssertCode(ex, ErrorCodes.OfferQuantityTooHigh);
    }

    [Fact]
    public async Task Alternative_StoresTheChangedValues_AndTheResponseCarriesThem()
    {
        var created = await Submit(new CreateOfferItemRequest(_itemId, 20m, 10, IsAlternative: true,
            AlternativeSpecValues: new Dictionary<string, string> { ["gsm"] = " 160 ", ["colour"] = "Navy" }));

        var item = Assert.Single(created.Items);
        Assert.True(item.IsAlternative);
        Assert.Equal("160", item.AlternativeSpecValues!["gsm"]);
        Assert.Equal("Navy", item.AlternativeSpecValues["colour"]);

        Db.ChangeTracker.Clear();
        Assert.True(Db.Set<DealZone.Domain.Offers.OfferItem>().Single(i => i.OfferId == created.Id).IsAlternative);
    }

    [Fact]
    public async Task NotAnAlternative_IgnoresAnyValuesSent()
    {
        var created = await Submit(new CreateOfferItemRequest(_itemId, 20m, 10, IsAlternative: false,
            AlternativeSpecValues: new Dictionary<string, string> { ["gsm"] = "160" }));
        var item = Assert.Single(created.Items);
        Assert.False(item.IsAlternative);
        Assert.Null(item.AlternativeSpecValues);
        Db.ChangeTracker.Clear();
        Assert.Null(Db.Set<DealZone.Domain.Offers.OfferItem>().Single(i => i.OfferId == created.Id).AlternativeSpecValuesJson);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Alternative_WithoutValidValues_IsRejected(bool sendEmptyValue)
    {
        var values = sendEmptyValue ? new Dictionary<string, string> { ["gsm"] = "  " } : null;
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Submit(new CreateOfferItemRequest(_itemId, 20m, 10, IsAlternative: true, AlternativeSpecValues: values)));
        AssertCode(ex, ErrorCodes.OfferAlternativeInvalid);
    }

    [Fact]
    public async Task Comparison_ShowsRequestedQuantity_AndTheAlternativeValues()
    {
        await Submit(new CreateOfferItemRequest(_itemId, 20m, 6, IsAlternative: true,
            AlternativeSpecValues: new Dictionary<string, string> { ["gsm"] = "160" }));
        ActAsBuyer();
        var item = Assert.Single(Assert.Single(await Offers().GetOffersForRfqAsync(_rfq.Id)).Items);
        Assert.Equal(10m, item.RequestedQuantity);
        Assert.Equal(6m, item.OfferedQuantity);
        Assert.True(item.IsAlternative);
        var shown = Assert.Single(item.AlternativeSpecDisplay!);
        Assert.Equal(("gsm", "160"), (shown.Key, shown.Value));
    }
}
