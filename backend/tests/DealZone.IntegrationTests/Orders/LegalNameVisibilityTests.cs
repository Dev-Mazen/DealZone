using DealZone.Application.Common.Interfaces;
using DealZone.Application.Companies.DTOs;
using DealZone.Domain.Deals;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Privacy;

namespace DealZone.IntegrationTests.Orders;

/// <summary>Legal name: hidden before PO confirmation (directory, public profile, deal), shown after it (single visibility rule).</summary>
public class LegalNameVisibilityTests : OrderFlowTestBase
{
    public LegalNameVisibilityTests()
    {
        Supplier.LegalName = "Supplier Co for Trading LLC";
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
    }

    private CompanyService Companies() => new(Db, User, Clock, TestServiceKit.NoOp<ICurrentCompanyContext>());

    [Fact]
    public async Task Directory_And_PublicProfile_NeverReturnTheLegalName_ToOthers()
    {
        var page = await Companies().GetPublicSuppliersAsync(new CompanyDirectoryFilter());
        Assert.NotEmpty(page.Items);
        Assert.All(page.Items, s => Assert.Null(s.LegalName));

        var profile = await Companies().GetPublicCompanyProfileAsync(Supplier.Id);
        Assert.Equal("Supplier Co", profile.TradeName);
        Assert.Null(profile.LegalName);
    }

    [Fact]
    public async Task Directory_SearchByLegalName_DoesNotRevealTheCompany()
    {
        var page = await Companies().GetPublicSuppliersAsync(new CompanyDirectoryFilter(Search: "Trading LLC"));
        Assert.Empty(page.Items);
    }

    [Fact]
    public async Task Deal_LegalName_OnlyAfterBothConfirm()
    {
        var before = NewDeal(OrderStatus.Confirmed, poConfirmed: false);
        ActAsBuyer();
        Assert.Null((await DealService().GetDealByIdAsync(before.Id)).Contacts!.Supplier.LegalName);

        var after = NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        Assert.Equal("Supplier Co for Trading LLC", (await DealService().GetDealByIdAsync(after.Id)).Contacts!.Supplier.LegalName);
    }
}
