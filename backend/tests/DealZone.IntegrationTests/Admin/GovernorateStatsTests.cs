using DealZone.Domain.Catalog;
using DealZone.Domain.Offers;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Privacy;
using Microsoft.Extensions.Caching.Memory;

namespace DealZone.IntegrationTests.Admin;

/// <summary>Item 19: RFQs per governorate and the share that received quotes, by date and sector.</summary>
public class GovernorateStatsTests
{
    private readonly DealZone.Infrastructure.Persistence.DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly Guid _textiles = Guid.NewGuid();
    private readonly Guid _cotton = Guid.NewGuid();
    private readonly Guid _metals = Guid.NewGuid();
    private static readonly DateTimeOffset Jan = new(2026, 1, 15, 0, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Mar = new(2026, 3, 15, 0, 0, 0, TimeSpan.Zero);

    public GovernorateStatsTests()
    {
        _db.MaterialCategories.AddRange(
            new MaterialCategory { Id = _textiles, Code = "TEXTILES", NameAr = "نسيج", NameEn = "Textiles" },
            new MaterialCategory { Id = _cotton, Code = "COTTON", NameAr = "قطن", NameEn = "Cotton", ParentCategoryId = _textiles },
            new MaterialCategory { Id = _metals, Code = "METALS", NameAr = "معادن", NameEn = "Metals" });
        Add("cairo", "Cairo", _cotton, Jan, quoted: true);
        Add("cairo", "القاهرة", _textiles, Mar, quoted: false);
        Add("cairo", "Cairo", _metals, Mar, quoted: true);
        Add("giza", "Giza", _cotton, Mar, quoted: false);
        Add(null, "Old Town", _cotton, Mar, quoted: true);                 // unmapped old value
        Add("giza", "Giza", _cotton, Mar, quoted: true, status: RfqStatus.Draft); // drafts don't count
        Add("giza", "Giza", _cotton, Mar, quoted: true, withdrawnOnly: true);     // only a withdrawn quote
        _db.SaveChanges();
    }

    private void Add(string? code, string text, Guid category, DateTimeOffset at, bool quoted, RfqStatus status = RfqStatus.Published, bool withdrawnOnly = false)
    {
        var rfq = new Rfq { Id = Guid.NewGuid(), RfqNumber = Guid.NewGuid().ToString("N")[..8], Title = "t", Status = status, DeliveryGovernorate = text,
            DeliveryGovernorateCode = code, TargetCategoryId = category, PublishedAtUtc = at, CreatedAtUtc = at };
        _db.Rfqs.Add(rfq);
        if (quoted)
            _db.Offers.Add(new Offer { Id = Guid.NewGuid(), RfqId = rfq.Id, OfferNumber = Guid.NewGuid().ToString("N")[..8], Status = withdrawnOnly ? OfferStatus.Withdrawn : OfferStatus.Submitted });
    }

    private GovernorateStatsService Service() => new(_db, new GovernorateDirectory(_db, new MemoryCache(new MemoryCacheOptions())));

    [Fact]
    public async Task CountsPerGovernorate_WithQuotedShare_AndListsEveryGovernorate()
    {
        var r = await Service().GetRfqStatsAsync(null, null, null);
        Assert.Equal(6, r.TotalRfqs);         // draft excluded
        Assert.Equal(3, r.TotalWithQuotes);   // withdrawn-only quote doesn't count
        var cairo = r.Rows.Single(x => x.Code == "cairo");
        Assert.Equal(3, cairo.RfqCount);
        Assert.Equal(2, cairo.RfqsWithQuotes);
        Assert.Equal(66.7m, cairo.QuotedSharePercent);
        var giza = r.Rows.Single(x => x.Code == "giza");
        Assert.Equal(2, giza.RfqCount);
        Assert.Equal(0m, giza.QuotedSharePercent);
        Assert.Null(r.Rows.Single(x => x.Code == "aswan").QuotedSharePercent); // listed with zero RFQs
        Assert.Equal(27 + 1, r.Rows.Count);
        Assert.Equal("Old Town", r.Rows.Single(x => x.Code == null).RawName);
    }

    [Fact]
    public async Task FiltersBySector_IncludingSubCategories_AndByDate()
    {
        var textiles = await Service().GetRfqStatsAsync(null, null, "textiles");
        Assert.Equal(2, textiles.Rows.Single(x => x.Code == "cairo").RfqCount); // metals RFQ excluded

        var march = await Service().GetRfqStatsAsync(new DateTimeOffset(2026, 3, 1, 0, 0, 0, TimeSpan.Zero), null, null);
        Assert.Equal(2, march.Rows.Single(x => x.Code == "cairo").RfqCount); // January RFQ excluded
    }
}
