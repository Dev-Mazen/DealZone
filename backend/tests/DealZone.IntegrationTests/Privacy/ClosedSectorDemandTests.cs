using DealZone.Api.Controllers;
using DealZone.Application.Admin.DTOs;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Rfqs.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Companies;
using DealZone.Domain.Identity;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Logging.Abstractions;

namespace DealZone.IntegrationTests.Privacy;

/// <summary>Closed-sector demand: the flag is set once at submit time, the admin list has no contact data, nothing is routed.</summary>
public class ClosedSectorDemandTests
{
    private readonly DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly MaterialCategory _textiles = Cat("TEXTILES", true);
    private readonly MaterialCategory _metals = Cat("METALS", false);
    private readonly MaterialCategory _food = Cat("FOOD", false);
    private readonly User _user = new() { Id = Guid.NewGuid(), Email = "b@test.local", FullName = "Buyer Person", PhoneNumber = "01012345678" };
    private readonly Company _buyer;
    private readonly CountingRouter _router = new();

    private sealed class SeqNumbers : IRfqNumberGenerator
    {
        public Task<string> NextRfqNumberAsync(DateTimeOffset date, CancellationToken cancellationToken = default)
            => Task.FromResult("RFQ-D-" + Guid.NewGuid().ToString("N")[..6]);
    }

    private sealed class CountingRouter : IRfqSupplierRouter
    {
        public int Calls;
        public Task<IReadOnlyList<Guid>> SelectSuppliersAsync(Guid rfqId, CancellationToken cancellationToken = default)
        {
            Calls++;
            return Task.FromResult<IReadOnlyList<Guid>>([]);
        }
    }

    private static MaterialCategory Cat(string code, bool open) => new() { Id = Guid.NewGuid(), Code = code, NameAr = code, NameEn = code, IsOpen = open };

    public ClosedSectorDemandTests()
    {
        _db.AddRange(_textiles, _metals, _food, _user);
        _buyer = new Company
        {
            Id = Guid.NewGuid(), LegalName = "Secret Legal Name LLC", TradeName = "Nile Weavers", CompanyType = CompanyType.Buyer,
            VerificationStatus = CompanyVerificationStatus.Approved, Governorate = "Cairo", City = "Cairo", PrimaryContactUserId = _user.Id,
            Website = "https://secret-site.test",
        };
        _db.Companies.Add(_buyer);
        _db.CompanyMembers.Add(new CompanyMember { Id = Guid.NewGuid(), CompanyId = _buyer.Id, UserId = _user.Id, Role = CompanyRole.Owner, IsActive = true });
        _db.SaveChanges();
    }

    private RfqService Rfqs() => new(
        _db, new FakeCurrentUser { Id = _user.Id }, TestServiceKit.NoOp<INotificationService>(), new FixedClock(),
        new SeqNumbers(), _router, NullLogger<RfqService>.Instance);

    private SectorAdminService Admin() => new(_db, new FakeCurrentUser { Id = Guid.NewGuid() }, NullLogger<SectorAdminService>.Instance);

    private Task<RfqDetailResponse> Submit(MaterialCategory category, bool publish = true, string material = "Steel", decimal qty = 5) =>
        Rfqs().CreateRfqAsync(new CreateRfqRequest(
            "Need " + material, null, null, "Giza", "Giza", "secret street 1", new FixedClock().UtcNow.AddDays(5), null, null, null, null, publish,
            [new CreateRfqItemRequest(category.Id, null, material, "free text", qty, null)]));

    private bool Flag(Guid rfqId) => _db.Rfqs.Single(r => r.Id == rfqId).ClosedSectorDemand;

    [Fact]
    public async Task ClosedSector_FlagSet_NotRouted_BuyerStillSeesSectorClosed()
    {
        var rfq = await Submit(_metals);
        Assert.True(Flag(rfq.Id));
        Assert.True(rfq.SectorClosed);
        Assert.Equal(0, _router.Calls);
    }

    [Fact]
    public async Task OpenSector_FlagNotSet_AndRouted()
    {
        var rfq = await Submit(_textiles, material: "Cotton");
        Assert.False(Flag(rfq.Id));
        Assert.Equal(1, _router.Calls);
    }

    [Fact]
    public async Task Draft_HasNoFlag_UntilPublished_ThenFlagged()
    {
        var draft = await Submit(_metals, publish: false);
        Assert.False(Flag(draft.Id));
        await Rfqs().PublishRfqAsync(draft.Id);
        Assert.True(Flag(draft.Id));
        Assert.Equal(0, _router.Calls);
    }

    [Fact]
    public async Task Flag_IsNotChanged_WhenTheSectorOpensLater()
    {
        var rfq = await Submit(_metals);
        await Admin().SetOpenAsync(_metals.Id, true);
        Assert.True(Flag(rfq.Id));
        var later = await Submit(_metals, material: "Later");
        Assert.False(Flag(later.Id));
    }

    [Fact]
    public async Task DemandList_FiltersBySectorAndDate_Paginates_AndHasNoContactData()
    {
        var steel = await Submit(_metals, material: "Steel", qty: 7);
        await Submit(_food, material: "Sugar");
        await Submit(_textiles, material: "Cotton");

        var all = await Admin().ListDemandAsync(new ClosedSectorDemandFilter());
        Assert.Equal(2, all.TotalCount);
        Assert.DoesNotContain(all.Items, r => r.MaterialName == "Cotton");

        var metals = await Admin().ListDemandAsync(new ClosedSectorDemandFilter(SectorId: _metals.Id));
        var row = Assert.Single(metals.Items);
        Assert.Equal(steel.Id, row.RfqId);
        Assert.Equal("METALS", row.SectorCode);
        Assert.Equal("Steel", row.MaterialName);
        Assert.Equal(7, row.Quantity);
        Assert.Equal("Giza", row.DeliveryGovernorate);
        Assert.Equal("Nile Weavers", row.BuyerTradeName);

        var future = await Admin().ListDemandAsync(new ClosedSectorDemandFilter(FromUtc: DateTimeOffset.UtcNow.AddDays(1)));
        Assert.Equal(0, future.TotalCount);
        var past = await Admin().ListDemandAsync(new ClosedSectorDemandFilter(ToUtc: DateTimeOffset.UtcNow.AddDays(-1)));
        Assert.Equal(0, past.TotalCount);

        var page2 = await Admin().ListDemandAsync(new ClosedSectorDemandFilter(PageNumber: 2, PageSize: 1));
        Assert.Single(page2.Items);
        Assert.Equal(2, page2.TotalPages);

        // No contact data anywhere in the row or its serialized form.
        var json = System.Text.Json.JsonSerializer.Serialize(all);
        foreach (var secret in new[] { "Secret Legal Name", "01012345678", "secret-site.test", "secret street", "b@test.local", "Buyer Person" })
            Assert.DoesNotContain(secret, json);
        var props = typeof(ClosedSectorDemandRow).GetProperties().Select(p => p.Name.ToLowerInvariant());
        Assert.DoesNotContain(props, n => n.Contains("phone") || n.Contains("email") || n.Contains("address") || n.Contains("whatsapp"));
    }

    [Fact]
    public void DemandEndpoint_IsSystemAdminOnly()
    {
        var controller = typeof(AdminSectorsController);
        var attr = controller.GetCustomAttributes(typeof(AuthorizeAttribute), true).Cast<AuthorizeAttribute>().Single();
        Assert.Equal("SystemAdmin", attr.Policy);
        Assert.NotNull(controller.GetMethod("Demand"));
        Assert.Empty(controller.GetMethod("Demand")!.GetCustomAttributes(typeof(AllowAnonymousAttribute), true));
    }
}
