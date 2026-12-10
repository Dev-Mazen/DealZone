using DealZone.Application.Admin.DTOs;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Features;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Deals.Validators;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Orders;
using DealZone.IntegrationTests.Privacy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using MsOptions = Microsoft.Extensions.Options.Options;

namespace DealZone.IntegrationTests.Admin;

/// <summary>Commission settings (table over config), validation, audit, and the record made when a deal is Delivered.</summary>
public class CommissionTests : OrderFlowTestBase
{
    private sealed class Flags(params string[] on) : IFeatureFlags
    {
        public bool IsEnabled(string name) => on.Contains(name);
        public IReadOnlyDictionary<string, bool> GetAll() => FeatureFlagNames.All.ToDictionary(n => n, IsEnabled);
    }

    private static readonly Flags On = new(FeatureFlagNames.Commission);
    private static readonly Flags Off = new();

    private ICommissionSettingsProvider Provider(CommissionSettings? config = null) =>
        new CommissionSettingsProvider(Db, MsOptions.Create(config ?? new CommissionSettings()));

    private CommissionAdminService Admin(IFeatureFlags flags, CommissionSettings? config = null) =>
        new(Db, Provider(config), flags, User, Clock, NullLogger<CommissionAdminService>.Instance);

    private DealService Deals(IFeatureFlags flags) => new(Db, User, TestServiceKit.NoOp<INotificationService>(), TestServiceKit.NoOp<IEmailService>(),
        Clock, NullLogger<DealService>.Instance, new CancelDealRequestValidator(), new CreateDisputeRequestValidator(), new ResolveDisputeRequestValidator(),
        null, null, new CommissionRecorder(Db, Provider(), flags, Clock));

    // ---- calculator ----

    [Theory]
    [InlineData(100_000, 2, null, null, 2000)]
    [InlineData(1_000, 2, 50, null, 50)]          // below the minimum -> minimum
    [InlineData(1_000_000, 2, null, 5000, 5000)]  // above the maximum -> maximum
    [InlineData(100_000, 2.5, 10, 5000, 2500)]
    public void Calculator_AppliesRateThenMinMax(int total, double rate, int? min, int? max, int expected)
        => Assert.Equal((decimal)expected, CommissionCalculator.Compute((decimal)total, (decimal)rate, (decimal?)min, (decimal?)max));

    [Fact]
    public void Calculator_NoRate_NoAmount()
    {
        Assert.Null(CommissionCalculator.Compute(1000m, null, 10, 100));
        Assert.Null(CommissionCalculator.Compute(1000m, 0m, 10, 100));
    }

    // ---- settings: source, validation, audit ----

    [Fact]
    public async Task NothingConfigured_AllNull_SourceNone_FlagOff()
    {
        ActAsAdmin();
        var s = await Admin(Off).GetAsync();
        Assert.Null(s.RatePercent); Assert.Null(s.MinAmount); Assert.Null(s.MaxAmount); Assert.Null(s.FreeDeals);
        Assert.Equal(CommissionSource.None, s.Source);
        Assert.False(s.FeatureEnabled);
    }

    [Fact]
    public async Task ConfigIsOnlyAFallback_TableWinsOnceSaved()
    {
        ActAsAdmin();
        var cfg = new CommissionSettings { RatePercent = 3m };
        Assert.Equal(CommissionSource.Config, (await Admin(Off, cfg).GetAsync()).Source);
        Assert.Equal(3m, (await Admin(Off, cfg).GetAsync()).RatePercent);

        var saved = await Admin(Off, cfg).UpdateAsync(new UpdateCommissionSettingsRequest(1.5m, null, null, null));
        Assert.Equal(CommissionSource.Table, saved.Source);
        Assert.Equal(1.5m, saved.RatePercent);
        Assert.Equal(1.5m, (await Provider(cfg).GetEffectiveAsync()).RatePercent);
    }

    [Theory]
    [InlineData(-1, null, null, null, ErrorCodes.CommissionRateInvalid)]
    [InlineData(100.5, null, null, null, ErrorCodes.CommissionRateInvalid)]
    [InlineData(2, -5, null, null, ErrorCodes.CommissionAmountInvalid)]
    [InlineData(2, null, -5, null, ErrorCodes.CommissionAmountInvalid)]
    [InlineData(2, 500, 100, null, ErrorCodes.CommissionMinGreaterThanMax)]
    [InlineData(2, null, null, -1, ErrorCodes.CommissionFreeDealsInvalid)]
    public async Task Validation_RejectsWithCode(double rate, int? min, int? max, int? free, string code)
    {
        ActAsAdmin();
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Admin(Off).UpdateAsync(
            new UpdateCommissionSettingsRequest((decimal)rate, (decimal?)min, (decimal?)max, free)));
        Assert.Contains(code, ex.ErrorCodes.Values.SelectMany(v => v));
        Assert.Empty(Db.CommissionSettings);
        Assert.Empty(Db.CommissionSettingAudits);
    }

    [Fact]
    public async Task Update_WritesAuditWithWhoWhenBeforeAfter()
    {
        ActAsAdmin();
        var adminId = User.Id;
        await Admin(Off).UpdateAsync(new UpdateCommissionSettingsRequest(2m, 10m, 500m, 3));
        await Admin(Off).UpdateAsync(new UpdateCommissionSettingsRequest(4m, 10m, 500m, 3));

        var rows = await Admin(Off).ListAuditAsync(10);
        Assert.Equal(2, rows.Count);
        Assert.All(rows, r => Assert.Equal(adminId, r.ChangedByUserId));
        Assert.All(rows, r => Assert.Equal(Clock.UtcNow, r.ChangedAtUtc));
        var first = Assert.Single(rows, r => r.AfterJson.Contains("\"ratePercent\":2"));
        Assert.Contains("\"ratePercent\":null", first.BeforeJson);
        var second = Assert.Single(rows, r => r.AfterJson.Contains("\"ratePercent\":4"));
        Assert.Contains("\"ratePercent\":2", second.BeforeJson);
    }

    // ---- VAT on the commission ----

    [Fact]
    public async Task Vat_DefaultsToNotRegistered_WithTheSystemDefaultRate()
    {
        ActAsAdmin();
        var s = await Admin(Off).GetAsync();
        Assert.False(s.VatRegistered);
        Assert.Equal(14m, s.VatRatePercent);   // PricingSettings default, used only once registered
        Assert.Null(s.CommissionEnabled);
    }

    [Fact]
    public async Task Vat_SavedAndAudited()
    {
        ActAsAdmin();
        var saved = await Admin(Off).UpdateAsync(new UpdateCommissionSettingsRequest(2m, null, null, null, true, true, 10m));
        Assert.True(saved.VatRegistered);
        Assert.Equal(10m, saved.VatRatePercent);
        Assert.True(saved.CommissionEnabled);
        Assert.True(saved.FeatureEnabled);   // the admin switch wins although the config flag is OFF
        var row = Assert.Single(await Admin(Off).ListAuditAsync(5));
        Assert.Contains("\"vatRegistered\":false", row.BeforeJson);
        Assert.Contains("\"vatRegistered\":true", row.AfterJson);
        Assert.Contains("\"vatRatePercent\":10", row.AfterJson);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(100.5)]
    public async Task Vat_RateOutOfRange_Rejected(double vat)
    {
        ActAsAdmin();
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Admin(Off).UpdateAsync(
            new UpdateCommissionSettingsRequest(2m, null, null, null, null, true, (decimal)vat)));
        Assert.Contains(ErrorCodes.CommissionRateInvalid, ex.ErrorCodes.Values.SelectMany(v => v));
    }

    [Fact]
    public async Task AdminSwitchOn_RecordsCommissionEvenWithConfigFlagOff()
    {
        ActAsAdmin();
        await Admin(Off).UpdateAsync(new UpdateCommissionSettingsRequest(2m, null, null, null, CommissionEnabled: true));
        var deal = NewDeal(OrderStatus.DepositPaid, poConfirmed: true, price: 10_000m);
        ActAsBuyer();
        await Deals(Off).MarkDeliveredAsync(deal.Id);
        var r = Db.CommissionRecords.AsNoTracking().Single();
        Assert.True(r.CommissionEnabled);
        Assert.Equal(200m, r.CommissionAmount);
    }

    // ---- records at Delivered ----

    [Fact]
    public async Task FlagOff_DeliveredDeal_RecordsValueOnly()
    {
        ActAsAdmin();
        await Admin(Off).UpdateAsync(new UpdateCommissionSettingsRequest(2m, null, null, null)); // settings exist but flag is OFF
        var deal = NewDeal(OrderStatus.DepositPaid, poConfirmed: true, price: 80_000m);
        ActAsBuyer();
        await Deals(Off).MarkDeliveredAsync(deal.Id);

        var r = Db.CommissionRecords.AsNoTracking().Single();
        Assert.Equal(deal.Id, r.DealId);
        Assert.Equal(80_000m, r.DealValue);
        Assert.False(r.CommissionEnabled);
        Assert.Null(r.CommissionAmount);
        Assert.Null(r.RatePercent);
    }

    [Fact]
    public async Task FlagOn_DeliveredDeal_ComputesFromSettings_AndIsIdempotent()
    {
        ActAsAdmin();
        await Admin(On).UpdateAsync(new UpdateCommissionSettingsRequest(2m, 2_000m, 5_000m, null));
        var deal = NewDeal(OrderStatus.DepositPaid, poConfirmed: true, price: 50_000m); // 2% = 1000 -> min 2000
        ActAsBuyer();
        await Deals(On).MarkDeliveredAsync(deal.Id);

        var r = Db.CommissionRecords.AsNoTracking().Single();
        Assert.True(r.CommissionEnabled);
        Assert.Equal(2_000m, r.CommissionAmount);
        Assert.Equal(2m, r.RatePercent);
        Assert.False(r.IsFreeDeal);

        // Recording again (e.g. a dispute resumed to Delivered) never duplicates.
        await new CommissionRecorder(Db, Provider(), On, Clock).EnsureRecordAsync(Db.Deals.AsNoTracking().Single(d => d.Id == deal.Id));
        await Db.SaveChangesAsync();
        Assert.Equal(1, Db.CommissionRecords.Count());
    }

    [Fact]
    public async Task FlagOn_NoRateConfigured_RecordsValueWithNullAmount()
    {
        var deal = NewDeal(OrderStatus.DepositPaid, poConfirmed: true);
        ActAsBuyer();
        await Deals(On).MarkDeliveredAsync(deal.Id);
        var r = Db.CommissionRecords.AsNoTracking().Single();
        Assert.True(r.CommissionEnabled);
        Assert.Null(r.CommissionAmount);
        Assert.Equal(100_000m, r.DealValue);
    }

    [Fact]
    public async Task FreeDeals_FirstNPerSupplierAreFree_ThenCharged()
    {
        ActAsAdmin();
        await Admin(On).UpdateAsync(new UpdateCommissionSettingsRequest(2m, null, null, 2));
        var deals = Enumerable.Range(0, 3).Select(_ => NewDeal(OrderStatus.DepositPaid, poConfirmed: true, price: 10_000m)).ToList();
        ActAsBuyer();
        foreach (var d in deals) await Deals(On).MarkDeliveredAsync(d.Id);

        var records = Db.CommissionRecords.AsNoTracking().OrderBy(r => r.RecordedAtUtc).ThenBy(r => r.IsFreeDeal ? 0 : 1).ToList();
        Assert.Equal(2, records.Count(r => r.IsFreeDeal && r.CommissionAmount == 0m));
        var charged = Assert.Single(records, r => !r.IsFreeDeal);
        Assert.Equal(200m, charged.CommissionAmount);
    }

    [Fact]
    public async Task FreeDealsDoNotCountDealsDeliveredWhileFlagWasOff()
    {
        ActAsAdmin();
        await Admin(Off).UpdateAsync(new UpdateCommissionSettingsRequest(2m, null, null, 1));
        var early = NewDeal(OrderStatus.DepositPaid, poConfirmed: true, price: 10_000m);
        ActAsBuyer();
        await Deals(Off).MarkDeliveredAsync(early.Id);          // flag OFF: value only

        var later = NewDeal(OrderStatus.DepositPaid, poConfirmed: true, price: 10_000m);
        await Deals(On).MarkDeliveredAsync(later.Id);           // flag ON: still gets the one free deal
        Assert.True(Db.CommissionRecords.AsNoTracking().Single(r => r.DealId == later.Id).IsFreeDeal);
    }

    [Fact]
    public async Task OnlyTheBuyerPathsCreateRecords_NotReadingSettings()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        ActAsBuyer();
        await Assert.ThrowsAnyAsync<Exception>(() => Deals(On).MarkDeliveredAsync(deal.Id)); // Confirmed -> Delivered is not allowed
        Assert.Empty(Db.CommissionRecords);
    }
}
