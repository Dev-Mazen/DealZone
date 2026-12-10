using DealZone.Application.Offers.DTOs;
using DealZone.Application.Offers.Validators;
using Xunit;

namespace DealZone.UnitTests.Offers;

public class OfferValidatorTests
{
    private readonly CreateOfferRequestValidator _createOfferValidator = new();
    private readonly CreateOfferItemRequestValidator _createItemValidator = new();
    private readonly ReviseOfferRequestValidator _reviseOfferValidator = new();
    private readonly RejectOfferRequestValidator _rejectOfferValidator = new();
    private readonly WithdrawOfferRequestValidator _withdrawOfferValidator = new();

    [Fact]
    public void CreateOffer_WithValidData_ShouldPass()
    {
        var request = new CreateOfferRequest(
            DeliveryLeadTimeDays: 7,
            ShippingIncluded: true,
            PaymentTerms: "50% advance, 50% on delivery",
            ValidityDateUtc: DateTimeOffset.UtcNow.AddDays(14),
            Currency: "EGP",
            Notes: "Ex-factory delivery option available",
            Items: new List<CreateOfferItemRequest>
            {
                new(Guid.NewGuid(), 35000, 100, "High tensile B500DWR", "Mill certs included")
            },
            DeliveryScope: "AllEgypt",
            DeliveryCost: 0m);

        var result = _createOfferValidator.Validate(request);

        Assert.True(result.IsValid);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    public void CreateOffer_WithNonPositiveLeadTime_ShouldFail(int leadTime)
    {
        var request = new CreateOfferRequest(
            DeliveryLeadTimeDays: leadTime,
            ShippingIncluded: false,
            PaymentTerms: "Cash",
            ValidityDateUtc: DateTimeOffset.UtcNow.AddDays(7),
            Currency: "EGP",
            Notes: null,
            Items: new List<CreateOfferItemRequest>
            {
                new(Guid.NewGuid(), 1000, 10, null, null)
            });

        var result = _createOfferValidator.Validate(request);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateOfferRequest.DeliveryLeadTimeDays));
    }

    // Item 13: payment terms are optional (deposit % and delivery terms are structured fields now).
    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public void CreateOffer_WithEmptyPaymentTerms_IsAllowed(string? paymentTerms)
    {
        var request = new CreateOfferRequest(
            DeliveryLeadTimeDays: 5,
            ShippingIncluded: false,
            PaymentTerms: paymentTerms!,
            ValidityDateUtc: DateTimeOffset.UtcNow.AddDays(7),
            Currency: "EGP",
            Notes: null,
            Items: new List<CreateOfferItemRequest>
            {
                new(Guid.NewGuid(), 1000, 10, null, null)
            },
            DeliveryScope: "WarehousePickup");

        var result = _createOfferValidator.Validate(request);

        Assert.DoesNotContain(result.Errors, e => e.PropertyName == nameof(CreateOfferRequest.PaymentTerms));
        Assert.True(result.IsValid);
    }

    [Theory]
    [InlineData("AllEgypt", null, true)]   // delivered: cost required
    [InlineData("AllEgypt", 0.0, false)]   // 0 = included in the price
    [InlineData("WarehousePickup", null, false)]
    [InlineData(null, 10.0, true)]          // scope required
    public void CreateOffer_DeliveryScopeAndCost_Rules(string? scope, double? cost, bool expectError)
    {
        var request = new CreateOfferRequest(5, false, "", DateTimeOffset.UtcNow.AddDays(7), "EGP", null,
            new List<CreateOfferItemRequest> { new(Guid.NewGuid(), 10.5m, 10) }, DeliveryScope: scope, DeliveryCost: (decimal?)cost);

        Assert.Equal(expectError, !_createOfferValidator.Validate(request).IsValid);
    }

    [Fact]
    public void CreateOffer_WithPastValidityDate_ShouldFail()
    {
        var request = new CreateOfferRequest(
            DeliveryLeadTimeDays: 5,
            ShippingIncluded: false,
            PaymentTerms: "Cash",
            ValidityDateUtc: DateTimeOffset.UtcNow.AddDays(-1),
            Currency: "EGP",
            Notes: null,
            Items: new List<CreateOfferItemRequest>
            {
                new(Guid.NewGuid(), 1000, 10, null, null)
            });

        var result = _createOfferValidator.Validate(request);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateOfferRequest.ValidityDateUtc));
    }

    [Fact]
    public void CreateOffer_WithNoItems_ShouldFail()
    {
        var request = new CreateOfferRequest(
            DeliveryLeadTimeDays: 5,
            ShippingIncluded: false,
            PaymentTerms: "Cash",
            ValidityDateUtc: DateTimeOffset.UtcNow.AddDays(7),
            Currency: "EGP",
            Notes: null,
            Items: new List<CreateOfferItemRequest>());

        var result = _createOfferValidator.Validate(request);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateOfferRequest.Items));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-100)]
    public void CreateOfferItem_WithNonPositivePrice_ShouldFail(decimal price)
    {
        var item = new CreateOfferItemRequest(Guid.NewGuid(), price, 50, null, null);
        var result = _createItemValidator.Validate(item);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateOfferItemRequest.UnitPrice));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    public void CreateOfferItem_WithNonPositiveQuantity_ShouldFail(decimal quantity)
    {
        var item = new CreateOfferItemRequest(Guid.NewGuid(), 1500, quantity, null, null);
        var result = _createItemValidator.Validate(item);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateOfferItemRequest.OfferedQuantity));
    }

    [Fact]
    public void CreateOfferItem_WithEmptyRfqItemId_ShouldFail()
    {
        var item = new CreateOfferItemRequest(Guid.Empty, 1500, 10, null, null);
        var result = _createItemValidator.Validate(item);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateOfferItemRequest.RfqItemId));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public void RejectOffer_WithEmptyReason_ShouldFail(string? reason)
    {
        var request = new RejectOfferRequest(reason!);
        var result = _rejectOfferValidator.Validate(request);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(RejectOfferRequest.Reason));
    }

    [Fact]
    public void RejectOffer_WithValidReason_ShouldPass()
    {
        var request = new RejectOfferRequest("Price exceeds project budget.");
        var result = _rejectOfferValidator.Validate(request);

        Assert.True(result.IsValid);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Material no longer available in inventory.")]
    public void WithdrawOffer_WithValidOrEmptyReason_ShouldPass(string? reason)
    {
        var request = new WithdrawOfferRequest(reason);
        var result = _withdrawOfferValidator.Validate(request);

        Assert.True(result.IsValid);
    }

    [Fact]
    public void WithdrawOffer_WithReasonExceeding1000Chars_ShouldFail()
    {
        var longReason = new string('A', 1001);
        var request = new WithdrawOfferRequest(longReason);
        var result = _withdrawOfferValidator.Validate(request);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(WithdrawOfferRequest.Reason));
    }
}


public class QuoteAlternativeRulesTests
{
    [Fact]
    public void NotAnAlternative_NeedsNothing() => Assert.Null(QuoteRules.AlternativeError(false, null));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public void Alternative_WithoutValues_IsInvalid(string? value)
    {
        var values = value is null ? null : new Dictionary<string, string>();
        Assert.NotNull(QuoteRules.AlternativeError(true, values));
    }

    [Fact]
    public void Alternative_WithShortValues_IsValid() =>
        Assert.Null(QuoteRules.AlternativeError(true, new Dictionary<string, string> { ["gsm"] = "160", ["colour"] = "Navy" }));

    [Theory]
    [InlineData("bad key", "x")]
    [InlineData("gsm", " ")]
    [InlineData("gsm", "call me on 01012345678")]
    public void Alternative_WithBadKeyEmptyOrContactValue_IsInvalid(string key, string value) =>
        Assert.NotNull(QuoteRules.AlternativeError(true, new Dictionary<string, string> { [key] = value }));

    [Fact]
    public void Alternative_ValueTooLong_IsInvalid() =>
        Assert.NotNull(QuoteRules.AlternativeError(true, new Dictionary<string, string> { ["colour"] = new string('a', QuoteRules.AlternativeValueMaxLength + 1) }));

    [Fact]
    public void ItemValidator_RejectsAnAlternativeWithoutValues()
    {
        var result = new CreateOfferItemRequestValidator().Validate(new CreateOfferItemRequest(Guid.NewGuid(), 10, 5, IsAlternative: true));
        Assert.Contains(result.Errors, e => e.ErrorCode == "offer.alternative.invalid");
    }
}

public class QuotePaymentPlanRulesTests
{
    [Theory]
    [InlineData(null, true)]
    [InlineData(0.0, true)]
    [InlineData(30.0, true)]
    [InlineData(100.0, true)]
    [InlineData(25.5, true)]
    [InlineData(-1.0, false)]
    [InlineData(100.5, false)]
    [InlineData(12.345, false)]
    public void Deposit_IsBetweenZeroAndAHundred(double? percent, bool valid) =>
        Assert.Equal(valid, QuoteRules.IsValidDeposit((decimal?)percent));

    [Theory]
    [InlineData(null, true)]
    [InlineData(0, true)]
    [InlineData(30, true)]
    [InlineData(365, true)]
    [InlineData(-1, false)]
    [InlineData(366, false)]
    public void BalanceTiming_IsOnDeliveryOrUpToAYearAfter(int? days, bool valid) =>
        Assert.Equal(valid, QuoteRules.IsValidBalanceDays(days));

    [Theory]
    [InlineData(30.0, 14, 14)]
    [InlineData(0.0, 14, 14)]
    [InlineData(100.0, 14, null)]
    [InlineData(null, 14, null)]
    public void Timing_IsKeptOnlyWhenABalanceRemains(double? deposit, int days, int? expected) =>
        Assert.Equal(expected, QuoteRules.NormalizeBalanceDays((decimal?)deposit, days));

    [Fact]
    public void Validators_RejectABadBalanceTiming()
    {
        var items = new List<CreateOfferItemRequest> { new(Guid.NewGuid(), 10, 5) };
        var request = new CreateOfferRequest(7, false, "", DateTimeOffset.UtcNow.AddDays(5), null, null, items, 30m, "AllEgypt", null, 0m, 400);
        Assert.Contains(new CreateOfferRequestValidator().Validate(request).Errors, e => e.ErrorCode == "quote.balance.invalid");
        Assert.True(new CreateOfferRequestValidator().Validate(request with { BalanceDueDays = 14 }).IsValid);
    }
}
