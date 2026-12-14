using DealZone.Application.Common.Interfaces;
using DealZone.Application.Deals.DTOs;
using DealZone.Application.Deals.Validators;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Identity;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Privacy;
using Microsoft.Extensions.Logging.Abstractions;

namespace DealZone.IntegrationTests.Orders;

/// <summary>Buyer + supplier companies, one deal, and service factories on an in-memory database.</summary>
public abstract class OrderFlowTestBase
{
    protected readonly DealZoneDbContext Db = TestServiceKit.NewContext();
    internal readonly FakeCurrentUser User = new();
    internal readonly FixedClock Clock = new();
    protected readonly Guid BuyerUserId = Guid.NewGuid();
    protected readonly Guid SupplierUserId = Guid.NewGuid();
    protected readonly Guid OutsiderUserId = Guid.NewGuid();
    protected readonly Company Buyer;
    protected readonly Company Supplier;
    protected readonly Company Outsider;

    protected OrderFlowTestBase()
    {
        Db.Users.AddRange(
            new User { Id = BuyerUserId, Email = "buyer@test.local", FullName = "Buyer", PhoneNumber = "+201011111111" },
            new User { Id = SupplierUserId, Email = "supplier@test.local", FullName = "Supplier", PhoneNumber = "+201022222222" },
            new User { Id = OutsiderUserId, Email = "outsider@test.local", FullName = "Outsider", PhoneNumber = "+201033333333" });
        Buyer = NewCompany("Buyer Co", CompanyType.Buyer, BuyerUserId);
        Supplier = NewCompany("Supplier Co", CompanyType.Supplier, SupplierUserId);
        Outsider = NewCompany("Outsider Co", CompanyType.Supplier, OutsiderUserId);
        Db.SaveChanges();
    }

    private Company NewCompany(string name, CompanyType type, Guid userId)
    {
        var c = new Company
        {
            Id = Guid.NewGuid(), LegalName = name, TradeName = name, IndustrySector = "Textiles", CompanyType = type,
            Governorate = "Cairo", City = "Nasr City", VerificationStatus = CompanyVerificationStatus.Approved,
            PrimaryContactUserId = userId,
        };
        Db.Companies.Add(c);
        Db.CompanyMembers.Add(new CompanyMember { Id = Guid.NewGuid(), CompanyId = c.Id, UserId = userId, Role = CompanyRole.Owner, IsActive = true });
        return c;
    }

    protected Deal NewDeal(OrderStatus status = OrderStatus.Confirmed, bool poConfirmed = false, decimal price = 100_000m)
    {
        var deal = new Deal
        {
            Id = Guid.NewGuid(), DealNumber = "DEAL-" + Guid.NewGuid().ToString("N")[..6], BuyerCompanyId = Buyer.Id,
            SupplierCompanyId = Supplier.Id, AgreedPrice = price, Currency = "EGP", Status = status,
            ConfirmedByBuyerAtUtc = poConfirmed ? Clock.UtcNow : null,
            ConfirmedBySupplierAtUtc = poConfirmed ? Clock.UtcNow : null,
            ConfirmedAtUtc = poConfirmed ? Clock.UtcNow : null,
        };
        Db.Deals.Add(deal);
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
        return deal;
    }

    protected void ActAsBuyer() { User.Id = BuyerUserId; User.CompanyId = Buyer.Id; User.IsSystemAdmin = false; }
    protected void ActAsSupplier() { User.Id = SupplierUserId; User.CompanyId = Supplier.Id; User.IsSystemAdmin = false; }
    protected void ActAsOutsider() { User.Id = OutsiderUserId; User.CompanyId = Outsider.Id; User.IsSystemAdmin = false; }
    protected void ActAsAdmin() { User.Id = Guid.NewGuid(); User.CompanyId = null; User.IsSystemAdmin = true; }

    protected DealService DealService() => new(Db, User, TestServiceKit.NoOp<INotificationService>(), TestServiceKit.NoOp<IEmailService>(),
        Clock, NullLogger<DealService>.Instance, new CancelDealRequestValidator(), new CreateDisputeRequestValidator(), new ResolveDisputeRequestValidator());

    protected Deal Reload(Guid id)
    {
        Db.ChangeTracker.Clear();
        return Db.Deals.Single(d => d.Id == id);
    }
}
