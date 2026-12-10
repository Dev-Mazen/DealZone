using DealZone.Domain.Deals;
using DealZone.Infrastructure.Services;
using Xunit;

namespace DealZone.IntegrationTests.Orders;

/// <summary>P2 L-02: the PO number (DZ-0001) is the number people see; the internal deal number is only the fallback.</summary>
public class OrderReferenceTests
{
    private readonly DealZone.Infrastructure.Persistence.DealZoneDbContext _db = Privacy.TestServiceKit.NewContext();

    private Deal NewDeal(string number) => new() { Id = Guid.NewGuid(), DealNumber = number, BuyerCompanyId = Guid.NewGuid(), SupplierCompanyId = Guid.NewGuid() };

    private PurchaseOrder Po(Deal deal, string number, PurchaseOrderStatus status) =>
        new() { Id = Guid.NewGuid(), DealId = deal.Id, Number = number, Sequence = long.Parse(number[3..]), Status = status, IssuedAtUtc = DateTimeOffset.UtcNow };

    [Fact]
    public async Task WithAnActivePurchaseOrder_TheReferenceIsThePoNumber()
    {
        var deal = NewDeal("DZ-DEAL-2026-0030");
        _db.AddRange(deal, Po(deal, "DZ-0001", PurchaseOrderStatus.Cancelled), Po(deal, "DZ-0002", PurchaseOrderStatus.Active));
        _db.SaveChanges();

        Assert.Equal("DZ-0002", await OrderReference.NumberAsync(_db, deal));
        Assert.Equal("DZ-0002", (await OrderReference.NumbersAsync(_db, [deal.Id]))[deal.Id]);
    }

    [Fact]
    public async Task BeforeAPurchaseOrderExists_TheDealNumberIsUsed_AndItIsNeverChanged()
    {
        var deal = NewDeal("DEAL-202612-990A79");
        _db.Add(deal);
        _db.SaveChanges();

        Assert.Equal("DEAL-202612-990A79", await OrderReference.NumberAsync(_db, deal));
        Assert.Empty(await OrderReference.NumbersAsync(_db, [deal.Id]));
        Assert.Equal("DEAL-202612-990A79", deal.DealNumber);
    }
}
