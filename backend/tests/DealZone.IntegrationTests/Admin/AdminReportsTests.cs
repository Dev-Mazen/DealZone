using System.Text;
using DealZone.Api.Controllers;
using DealZone.Application.Admin.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Offers;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Orders;
using Microsoft.AspNetCore.Authorization;
using MsOptions = Microsoft.Extensions.Options.Options;

namespace DealZone.IntegrationTests.Admin;

/// <summary>Item 20 part 1: no-quote RFQ list, deal log + CSV, dashboard counters.</summary>
public class AdminReportsTests : OrderFlowTestBase
{
    private readonly Guid _textiles = Guid.NewGuid();
    private readonly Guid _cotton = Guid.NewGuid();
    private readonly Guid _metals = Guid.NewGuid();

    public AdminReportsTests()
    {
        Db.MaterialCategories.AddRange(
            new MaterialCategory { Id = _textiles, Code = "TEXTILES", NameAr = "نسيج", NameEn = "Textiles" },
            new MaterialCategory { Id = _cotton, Code = "COTTON", NameAr = "قطن", NameEn = "Cotton", ParentCategoryId = _textiles },
            new MaterialCategory { Id = _metals, Code = "METALS", NameAr = "معادن", NameEn = "Metals" });
        // Contact data that must never leak into a list or the CSV.
        Buyer.LegalName = "SECRET BUYER LEGAL LLC";
        Supplier.LegalName = "SECRET SUPPLIER LEGAL LLC";
        Db.CompanyContactDetails.Add(new CompanyContactDetails { CompanyId = Buyer.Id, CorporatePhone = "+201099999991", AddressLine1 = "SECRET ADDRESS 1" });
        Db.CompanyContactDetails.Add(new CompanyContactDetails { CompanyId = Supplier.Id, CorporatePhone = "+201099999992", AddressLine1 = "SECRET ADDRESS 2" });
        Db.SaveChanges();
    }

    private AdminReportsService Service(int noQuoteHours = 24) => new(Db, Clock, MsOptions.Create(new AdminReportSettings { NoQuoteHours = noQuoteHours }));

    private Rfq AddRfq(double ageHours, string govCode = "cairo", Guid? category = null, bool quoted = false,
        RfqStatus status = RfqStatus.Published, bool closedSector = false)
    {
        var at = Clock.UtcNow.AddHours(-ageHours);
        var rfq = new Rfq
        {
            Id = Guid.NewGuid(), RfqNumber = "RFQ-" + Guid.NewGuid().ToString("N")[..6], Title = "t", Status = status,
            BuyerCompanyId = Buyer.Id, DeliveryGovernorate = govCode, DeliveryGovernorateCode = govCode,
            TargetCategoryId = category ?? _cotton, PublishedAtUtc = at, CreatedAtUtc = at, ClosedSectorDemand = closedSector,
        };
        Db.Rfqs.Add(rfq);
        if (quoted)
            Db.Offers.Add(new Offer { Id = Guid.NewGuid(), RfqId = rfq.Id, OfferNumber = Guid.NewGuid().ToString("N")[..8], Status = OfferStatus.Submitted });
        Db.SaveChanges();
        return rfq;
    }

    // ---- RFQs with no quote ----

    [Fact]
    public async Task NoQuoteList_UsesTheConfiguredThreshold_AndOnlyUnquotedPublishedRfqs()
    {
        var old = AddRfq(30);
        AddRfq(30, quoted: true);                          // has a quote
        AddRfq(2);                                         // too recent for 24 h
        AddRfq(30, status: RfqStatus.Draft);               // not submitted
        AddRfq(30, closedSector: true);                    // demand test: own list

        var r24 = await Service(24).ListNoQuoteRfqsAsync(new NoQuoteRfqFilter());
        Assert.Equal(24, r24.ThresholdHours);
        var row = Assert.Single(r24.Items.Items);
        Assert.Equal(old.Id, row.RfqId);
        Assert.Equal(30, row.AgeHours);
        Assert.Equal("TEXTILES", row.SectorCode);
        Assert.Equal("cairo", row.GovernorateCode);
        Assert.Equal("Buyer Co", row.BuyerTradeName);

        // A different threshold from configuration changes the result: nothing is hard-coded.
        Assert.Equal(2, (await Service(1).ListNoQuoteRfqsAsync(new NoQuoteRfqFilter())).Items.TotalCount);
        Assert.Empty((await Service(48).ListNoQuoteRfqsAsync(new NoQuoteRfqFilter())).Items.Items);
    }

    [Fact]
    public async Task NoQuoteList_FiltersBySectorAndGovernorate()
    {
        AddRfq(30, "cairo", _cotton);
        AddRfq(30, "giza", _cotton);
        AddRfq(30, "giza", _metals);

        Assert.Equal(2, (await Service().ListNoQuoteRfqsAsync(new NoQuoteRfqFilter(SectorCode: "textiles"))).Items.TotalCount); // sub-category rolls up
        Assert.Equal(2, (await Service().ListNoQuoteRfqsAsync(new NoQuoteRfqFilter(GovernorateCode: "giza"))).Items.TotalCount);
        var both = await Service().ListNoQuoteRfqsAsync(new NoQuoteRfqFilter("METALS", "giza"));
        Assert.Equal("METALS", Assert.Single(both.Items.Items).SectorCode);
        Assert.Empty((await Service().ListNoQuoteRfqsAsync(new NoQuoteRfqFilter("METALS", "cairo"))).Items.Items);
    }

    // ---- deal log ----

    private Deal AddDeal(decimal price, OrderStatus status, string govCode, Guid category)
    {
        var rfq = AddRfq(100, govCode, category, quoted: false);
        var deal = new Deal
        {
            Id = Guid.NewGuid(), DealNumber = "D-" + Guid.NewGuid().ToString("N")[..6], RfqId = rfq.Id,
            BuyerCompanyId = Buyer.Id, SupplierCompanyId = Supplier.Id, AgreedPrice = price, Currency = "EGP",
            Status = status, CreatedAtUtc = Clock.UtcNow.AddDays(-1),
        };
        Db.Deals.Add(deal);
        Db.SaveChanges();
        return deal;
    }

    [Fact]
    public async Task DealLog_ListsValuesAndFilters()
    {
        AddDeal(10_000m, OrderStatus.Confirmed, "cairo", _cotton);
        AddDeal(25_000m, OrderStatus.Completed, "giza", _cotton);
        AddDeal(5_000m, OrderStatus.Completed, "giza", _metals);

        var all = await Service().ListDealLogAsync(new DealLogFilter());
        Assert.Equal(3, all.Items.TotalCount);
        Assert.Equal(40_000m, all.TotalValue);

        Assert.Equal(2, (await Service().ListDealLogAsync(new DealLogFilter(GovernorateCode: "giza"))).Items.TotalCount);
        Assert.Equal(2, (await Service().ListDealLogAsync(new DealLogFilter(Status: OrderStatus.Completed))).Items.TotalCount);
        var textilesGiza = await Service().ListDealLogAsync(new DealLogFilter(SectorCode: "TEXTILES", GovernorateCode: "giza"));
        var row = Assert.Single(textilesGiza.Items.Items);
        Assert.Equal(25_000m, row.Value);
        Assert.Equal("TEXTILES", row.SectorCode);
        Assert.Equal("Supplier Co", row.SupplierTradeName);
        Assert.Empty((await Service().ListDealLogAsync(new DealLogFilter(FromUtc: Clock.UtcNow))).Items.Items);
    }

    [Fact]
    public async Task Csv_HasValuesAndTradeNamesOnly_NoContactData_AndRespectsFilters()
    {
        AddDeal(10_000m, OrderStatus.Confirmed, "cairo", _cotton);
        AddDeal(25_000.5m, OrderStatus.Completed, "giza", _metals);

        var csv = Encoding.UTF8.GetString(await Service().ExportDealLogCsvAsync(new DealLogFilter()));
        Assert.Contains("DealNumber,Sector,GovernorateCode,Governorate,Buyer,Supplier,Value,Currency,Status", csv);
        Assert.Contains("\"Buyer Co\"", csv);
        Assert.Contains("\"25000.50\"", csv);
        Assert.Contains("\"METALS\"", csv);
        foreach (var secret in new[] { "SECRET", "+2010999999", "buyer@test.local", "supplier@test.local" })
            Assert.DoesNotContain(secret, csv);
        foreach (var column in new[] { "Phone", "Email", "Address", "Whatsapp", "Legal" })
            Assert.DoesNotContain(column, csv.Split('\n')[0], StringComparison.OrdinalIgnoreCase);

        var filtered = Encoding.UTF8.GetString(await Service().ExportDealLogCsvAsync(new DealLogFilter(GovernorateCode: "cairo")));
        Assert.Contains("10000.00", filtered);
        Assert.DoesNotContain("25000.50", filtered);
    }

    [Fact]
    public async Task Csv_NeutralisesSpreadsheetFormulasInNames()
    {
        Buyer.TradeName = "=HYPERLINK(\"http://evil\")";
        Db.SaveChanges();
        AddDeal(1m, OrderStatus.Confirmed, "cairo", _cotton);
        var csv = Encoding.UTF8.GetString(await Service().ExportDealLogCsvAsync(new DealLogFilter()));
        Assert.Contains("\"'=HYPERLINK(", csv);
    }

    // ---- counters ----

    [Fact]
    public async Task Counters_NewRfqs_DealsPerStatus_Verifications_Disputes()
    {
        AddRfq(24);                                  // within 7 days
        AddRfq(24 * 10);                             // older than the 7-day window
        AddRfq(24, status: RfqStatus.Draft);         // drafts are not "new RFQs"
        var d1 = AddDeal(1m, OrderStatus.Confirmed, "cairo", _cotton);
        AddDeal(1m, OrderStatus.Confirmed, "cairo", _cotton);
        AddDeal(1m, OrderStatus.Completed, "cairo", _cotton);
        Supplier.VerificationStatus = CompanyVerificationStatus.UnderReview;
        Outsider.VerificationStatus = CompanyVerificationStatus.ChangesRequired;
        Db.DealDisputes.Add(new DealDispute { DealId = d1.Id, OpenedByCompanyId = Buyer.Id, OpenedByUserId = BuyerUserId, Reason = "r", Description = "d", Status = DisputeStatus.Open });
        Db.DealDisputes.Add(new DealDispute { DealId = d1.Id, OpenedByCompanyId = Buyer.Id, OpenedByUserId = BuyerUserId, Reason = "r", Description = "d", Status = DisputeStatus.Resolved });
        Db.SaveChanges();

        var c = await Service().GetCountersAsync();
        Assert.Equal(7, c.NewRfqsWindowDays);
        Assert.Equal(4, c.NewRfqs);                       // the 24 h RFQ + the 3 deal RFQs; not the 10-day-old one, not the draft
        Assert.Equal(2, c.DealsByStatus["Confirmed"]);
        Assert.Equal(1, c.DealsByStatus["Completed"]);
        Assert.Equal(2, c.PendingVerifications);          // UnderReview + ChangesRequired = the verification queue
        Assert.Equal(1, c.OpenDisputes);                  // the resolved one is not open
        Assert.Equal(24, c.NoQuoteThresholdHours);
        Assert.Equal(5, c.NoQuoteRfqs);
    }

    // ---- admin only ----

    [Theory]
    [InlineData(typeof(AdminReportsController))]
    [InlineData(typeof(AdminCommissionController))]
    [InlineData(typeof(AdminAnalyticsController))]
    public void Controllers_AreSystemAdminOnly(Type controller)
    {
        var authorize = controller.GetCustomAttributes(typeof(AuthorizeAttribute), true).Cast<AuthorizeAttribute>().ToList();
        Assert.Contains(authorize, a => a.Policy == "SystemAdmin");
        Assert.DoesNotContain(controller.GetMethods().SelectMany(m => m.GetCustomAttributes(typeof(AllowAnonymousAttribute), true)), _ => true);
    }
}
