using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Features;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Deals.DTOs;
using DealZone.Application.Deals.Validators;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Privacy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using MsOptions = Microsoft.Extensions.Options.Options;

namespace DealZone.IntegrationTests.Orders;

/// <summary>PO numbering (sequential, unique, race-safe), immutability, reissue, visibility and the commission/VAT rule.</summary>
public class PurchaseOrderServiceTests : OrderFlowTestBase
{
    private sealed class Flags(params string[] on) : IFeatureFlags
    {
        public bool IsEnabled(string name) => on.Contains(name);
        public IReadOnlyDictionary<string, bool> GetAll() => FeatureFlagNames.All.ToDictionary(n => n, IsEnabled);
    }

    public PurchaseOrderServiceTests()
    {
        Db.CompanyContactDetails.Add(new CompanyContactDetails { CompanyId = Buyer.Id, CorporatePhone = "+201011111111", AddressLine1 = "12 Makram Ebeid" });
        Db.CompanyContactDetails.Add(new CompanyContactDetails { CompanyId = Supplier.Id, CorporatePhone = "+201022222222", AddressLine1 = "Industrial zone, hall 4" });
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
    }

    private PurchaseOrderService Po(DealZoneDbContext? db = null, IFeatureFlags? flags = null, decimal? commissionRate = null, bool vatRegistered = false) => new(
        db ?? Db, User, Clock, flags ?? new Flags(),
        MsOptions.Create(new PurchaseOrderSettings()),
        MsOptions.Create(new PaymentSettings()),
        new CommissionSettingsProvider(db ?? Db, MsOptions.Create(new CommissionSettings { RatePercent = commissionRate, VatRegistered = vatRegistered })),
        NullLogger<PurchaseOrderService>.Instance);

    private DealService DealServiceWithPo() => new(Db, User, TestServiceKit.NoOp<INotificationService>(), TestServiceKit.NoOp<IEmailService>(),
        Clock, NullLogger<DealService>.Instance, new CancelDealRequestValidator(), new CreateDisputeRequestValidator(), new ResolveDisputeRequestValidator(),
        MsOptions.Create(new PaymentSettings()), Po());

    [Fact]
    public async Task FirstRead_IssuesDZ0001_ReadsAgain_SameNumber_NextDeal_DZ0002()
    {
        var a = NewDeal();
        var b = NewDeal();
        ActAsBuyer();
        var first = await Po().GetAsync(a.Id);
        var again = await Po().GetAsync(a.Id);
        var second = await Po().GetAsync(b.Id);

        Assert.Equal("DZ-0001", first.Number);
        Assert.Equal("DZ-0001", again.Number);
        Assert.Equal("DZ-0002", second.Number);
        Assert.Equal(2, Db.PurchaseOrders.Count());
    }

    [Fact]
    public async Task ParallelIssuing_FromTwoRequests_GivesDistinctSequentialNumbers()
    {
        var dbName = $"dz-po-{Guid.NewGuid():N}";
        DealZoneDbContext Ctx() => new(new DbContextOptionsBuilder<DealZoneDbContext>().UseInMemoryDatabase(dbName).Options);
        var deals = Enumerable.Range(0, 6).Select(_ => new Deal
        {
            Id = Guid.NewGuid(), DealNumber = "D-" + Guid.NewGuid().ToString("N")[..6], BuyerCompanyId = Buyer.Id,
            SupplierCompanyId = Supplier.Id, AgreedPrice = 1000m, Status = OrderStatus.Confirmed,
        }).ToList();
        await using (var seed = Ctx()) { seed.Deals.AddRange(deals); await seed.SaveChangesAsync(); }

        ActAsAdmin();
        var tasks = deals.Select(async d =>
        {
            await using var ctx = Ctx();
            var deal = await ctx.Deals.SingleAsync(x => x.Id == d.Id);
            return (await Po(ctx).EnsureIssuedAsync(deal)).Number;
        });
        var numbers = await Task.WhenAll(tasks);

        Assert.Equal(6, numbers.Distinct().Count());
        Assert.Equal(Enumerable.Range(1, 6).Select(i => $"DZ-{i:0000}"), numbers.OrderBy(n => n));
    }

    [Fact]
    public async Task Contact_HiddenUntilBothConfirm_ThenVisible_PoStampedAndUnchanged()
    {
        var deal = NewDeal();
        ActAsSupplier();
        var before = await Po().GetAsync(deal.Id);
        Assert.False(before.ContactVisible);
        Assert.Null(before.Terms.Buyer.Phone);
        Assert.Null(before.Terms.Buyer.Address);

        ActAsBuyer();
        await DealServiceWithPo().ConfirmDealAsync(deal.Id);
        ActAsSupplier();
        await DealServiceWithPo().ConfirmDealAsync(deal.Id);

        var after = await Po().GetAsync(deal.Id);
        Assert.Equal(before.Number, after.Number);           // same PO, not a new number
        Assert.True(after.Locked);
        Assert.True(after.ContactVisible);
        Assert.Equal("+201011111111", after.Terms.Buyer.Phone);
        Assert.Equal("12 Makram Ebeid", after.Terms.Buyer.Address);
        Assert.NotNull(Db.PurchaseOrders.AsNoTracking().Single().ConfirmedAtUtc);
        Assert.Equal(before.Terms.Total, after.Terms.Total);
    }

    [Fact]
    public async Task Admin_SeesContactAlways_Outsider_GetsNotFound()
    {
        var deal = NewDeal();
        ActAsAdmin();
        Assert.True((await Po().GetAsync(deal.Id)).ContactVisible);
        ActAsOutsider();
        await Assert.ThrowsAsync<NotFoundException>(() => Po().GetAsync(deal.Id));
    }

    [Fact]
    public async Task Reissue_CancelsOld_NewNumber_ResetsConfirmations_AdminOnly()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        ActAsBuyer();
        var old = await Po().GetAsync(deal.Id);
        await Assert.ThrowsAsync<ForbiddenException>(() => Po().ReissueAsync(deal.Id, new ReissuePurchaseOrderRequest("supplier address changed")));

        ActAsAdmin();
        var fresh = await Po().ReissueAsync(deal.Id, new ReissuePurchaseOrderRequest("supplier address changed"));

        Assert.NotEqual(old.Number, fresh.Number);
        Assert.Equal("DZ-0002", fresh.Number);
        Assert.False(fresh.Locked);
        Assert.Contains(fresh.PreviousNumbers, p => p.Number == old.Number && p.CancelledAtUtc != null);
        var oldRow = Db.PurchaseOrders.AsNoTracking().Single(p => p.Number == old.Number);
        Assert.Equal(PurchaseOrderStatus.Cancelled, oldRow.Status);
        Assert.Equal(fresh.Id, oldRow.ReplacedByPurchaseOrderId);
        Assert.False(Reload(deal.Id).IsPurchaseOrderConfirmed);
    }

    [Fact]
    public async Task Reissue_AfterDeposit_Returns409()
    {
        var deal = NewDeal(OrderStatus.DepositPaid, poConfirmed: true);
        ActAsAdmin();
        var ex = await Assert.ThrowsAsync<ConflictException>(() => Po().ReissueAsync(deal.Id, new ReissuePurchaseOrderRequest("change the price")));
        Assert.Equal(OrderStatusTransitions.InvalidTransitionCode, ex.GetCode());
    }

    [Fact]
    public async Task LegacyOrder_HasNoPurchaseOrder()
    {
        var deal = NewDeal(OrderStatus.Legacy);
        ActAsAdmin();
        var ex = await Assert.ThrowsAsync<ConflictException>(() => Po().GetAsync(deal.Id));
        Assert.Equal(PurchaseOrderService.NotAvailableCode, ex.GetCode());
    }

    [Fact]
    public async Task Commission_OnlyWithFlagAndRate_VatOnCommissionOnly()
    {
        Assert.Null(await Po().BuildCommissionAsync(100_000m));                                         // flag OFF
        Assert.Null(await Po(flags: new Flags(FeatureFlagNames.Commission)).BuildCommissionAsync(100_000m)); // no rate configured
        var c = (await Po(flags: new Flags(FeatureFlagNames.Commission), commissionRate: 2m, vatRegistered: true).BuildCommissionAsync(100_000m))!;
        Assert.Equal(2_000m, c.Amount);
        Assert.Equal(14m, c.VatPercent);
        Assert.Equal(280m, c.VatAmount);  // 14% of the commission, not of the goods
    }

    [Fact]
    public async Task Commission_NotVatRegistered_NoVatAtAll()
    {
        var c = (await Po(flags: new Flags(FeatureFlagNames.Commission), commissionRate: 2m).BuildCommissionAsync(100_000m))!;
        Assert.Equal(2_000m, c.Amount);
        Assert.Equal(0m, c.VatPercent);
        Assert.Equal(0m, c.VatAmount);
    }

    [Fact]
    public async Task Commission_AdminSwitchBeatsTheConfigFlag()
    {
        ActAsAdmin();
        var admin = new CommissionAdminService(Db, new CommissionSettingsProvider(Db, MsOptions.Create(new CommissionSettings())), new Flags(), User, Clock, NullLogger<CommissionAdminService>.Instance);
        await admin.UpdateAsync(new DealZone.Application.Admin.DTOs.UpdateCommissionSettingsRequest(2m, null, null, null, CommissionEnabled: true, VatRegistered: true, VatRatePercent: 10m));
        var c = (await Po(flags: new Flags()).BuildCommissionAsync(100_000m))!;   // config flag is OFF, admin switch is ON
        Assert.Equal(2_000m, c.Amount);
        Assert.Equal(10m, c.VatPercent);
        Assert.Equal(200m, c.VatAmount);

        await admin.UpdateAsync(new DealZone.Application.Admin.DTOs.UpdateCommissionSettingsRequest(2m, null, null, null, CommissionEnabled: false));
        Assert.Null(await Po(flags: new Flags(FeatureFlagNames.Commission)).BuildCommissionAsync(100_000m)); // admin OFF beats config ON
    }

    [Fact]
    public async Task Pdf_IsFiledUnderTheNumber_EnglishWithoutExtraFonts()
    {
        var deal = NewDeal();
        ActAsBuyer();
        var pdf = await Po().GetPdfAsync(deal.Id, "en");
        Assert.Equal("DZ-0001.pdf", pdf.FileName);
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(pdf.Content, 0, 4));
    }
}
