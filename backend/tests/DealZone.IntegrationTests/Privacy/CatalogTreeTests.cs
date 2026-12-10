using DealZone.Api.Controllers;
using DealZone.Application.Catalog.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Companies;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace DealZone.IntegrationTests.Privacy;

/// <summary>Round two D: one tree of sectors and categories. Archive instead of delete when anything refers to it; a new sector starts closed.</summary>
public class CatalogTreeTests
{
    private readonly DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly FakeCurrentUser _user = new() { Id = Guid.NewGuid(), IsSystemAdmin = true };
    private readonly MaterialCategory _textiles = Cat("TEXTILES");
    private readonly MaterialCategory _cotton;

    private static MaterialCategory Cat(string code, MaterialCategory? parent = null, bool open = true) =>
        new() { Id = Guid.NewGuid(), Code = code, NameAr = code, NameEn = code, ParentCategoryId = parent?.Id, IsOpen = open };

    public CatalogTreeTests()
    {
        _cotton = Cat("COTTON", _textiles);
        _db.AddRange(_textiles, _cotton);
        _db.SaveChanges();
    }

    private CatalogService Svc() => new(_db, _user, new ConfigurationBuilder().Build(), NullLogger<CatalogService>.Instance);

    private static CreateCategoryRequest Create(string name, Guid? parent = null) => new(parent, null, name, name, null, null);

    [Fact]
    public async Task A_new_sector_is_closed_by_default_and_a_new_category_under_it_is_not_a_sector()
    {
        var sector = await Svc().CreateCategoryAsync(Create("Chemicals"));
        var child = await Svc().CreateCategoryAsync(Create("Solvents", sector.Id));

        Assert.False(sector.IsOpen);
        Assert.Null(sector.ParentCategoryId);
        Assert.Equal(sector.Id, child.ParentCategoryId);
        Assert.False((await _db.MaterialCategories.FindAsync(sector.Id))!.IsOpen);
    }

    [Fact]
    public async Task Delete_is_blocked_when_a_product_refers_to_the_category_and_the_row_stays()
    {
        _db.CatalogProducts.Add(new CatalogProduct { Id = Guid.NewGuid(), CategoryId = _cotton.Id, SupplierCompanyId = Guid.NewGuid(), NameAr = "م", NameEn = "P", UnitPrice = 1 });
        await _db.SaveChangesAsync();

        var ex = await Assert.ThrowsAsync<ConflictException>(() => Svc().DeleteCategoryAsync(_cotton.Id));
        Assert.Equal(ErrorCodes.CategoryInUse, ex.GetCode());
        Assert.NotNull(await _db.MaterialCategories.FindAsync(_cotton.Id));
    }

    [Fact]
    public async Task Delete_is_blocked_for_an_rfq_line_a_company_sector_and_a_category_with_children()
    {
        _db.RfqItems.Add(new RfqItem { Id = Guid.NewGuid(), CategoryId = _cotton.Id, MaterialName = "x" });
        await _db.SaveChangesAsync();
        Assert.Equal(ErrorCodes.CategoryInUse, (await Assert.ThrowsAsync<ConflictException>(() => Svc().DeleteCategoryAsync(_cotton.Id))).GetCode());

        var sector = await Svc().CreateCategoryAsync(Create("Paper"));
        _db.Companies.Add(new Company { Id = Guid.NewGuid(), LegalName = "c", TradeName = "c", SectorId = sector.Id, Governorate = "Cairo", City = "Cairo" });
        await _db.SaveChangesAsync();
        Assert.Equal(ErrorCodes.CategoryInUse, (await Assert.ThrowsAsync<ConflictException>(() => Svc().DeleteCategoryAsync(sector.Id))).GetCode());

        Assert.Equal(ErrorCodes.CategoryHasChildren, (await Assert.ThrowsAsync<ConflictException>(() => Svc().DeleteCategoryAsync(_textiles.Id))).GetCode());
    }

    [Fact]
    public async Task An_unused_category_can_be_really_deleted()
    {
        var mistake = await Svc().CreateCategoryAsync(Create("Typo", _textiles.Id));
        await Svc().DeleteCategoryAsync(mistake.Id);
        Assert.Null(await _db.MaterialCategories.FindAsync(mistake.Id));
    }

    [Fact]
    public async Task Archive_hides_the_branch_from_the_public_list_and_by_id_but_the_admin_tree_and_history_keep_it()
    {
        _db.CatalogProducts.Add(new CatalogProduct { Id = Guid.NewGuid(), CategoryId = _cotton.Id, SupplierCompanyId = Guid.NewGuid(), NameAr = "م", NameEn = "P", UnitPrice = 1 });
        _textiles.IsOpen = false;
        await _db.SaveChangesAsync();

        await Svc().SetCategoryArchivedAsync(_textiles.Id, true);

        Assert.Empty(await Svc().GetCategoriesAsync(includeInactive: false));
        var adminTree = await Svc().GetCategoriesAsync(includeInactive: true);
        var root = Assert.Single(adminTree);
        Assert.True(root.IsArchived);
        Assert.True(Assert.Single(root.SubCategories).IsArchived);
        Assert.Equal(1, _db.CatalogProducts.IgnoreQueryFilters().Count(p => p.CategoryId == _cotton.Id));

        _user.IsSystemAdmin = false;
        await Assert.ThrowsAsync<NotFoundException>(() => Svc().GetCategoryByIdAsync(_cotton.Id));
    }

    [Fact]
    public async Task An_open_sector_must_be_closed_before_it_is_archived()
    {
        var ex = await Assert.ThrowsAsync<ConflictException>(() => Svc().SetCategoryArchivedAsync(_textiles.Id, true));
        Assert.Equal(ErrorCodes.SectorCloseBeforeArchive, ex.GetCode());
        Assert.False((await _db.MaterialCategories.FindAsync(_textiles.Id))!.IsArchived);
    }

    [Fact]
    public async Task Unarchive_restores_one_node_and_needs_its_parent_restored_first()
    {
        _textiles.IsOpen = false;
        await _db.SaveChangesAsync();
        await Svc().SetCategoryArchivedAsync(_textiles.Id, true);

        var ex = await Assert.ThrowsAsync<ConflictException>(() => Svc().SetCategoryArchivedAsync(_cotton.Id, false));
        Assert.Equal(ErrorCodes.CategoryParentArchived, ex.GetCode());

        await Svc().SetCategoryArchivedAsync(_textiles.Id, false);
        await Svc().SetCategoryArchivedAsync(_cotton.Id, false);
        var tree = await Svc().GetCategoriesAsync(includeInactive: false);
        Assert.Single(Assert.Single(tree).SubCategories);
    }

    [Fact]
    public async Task A_category_cannot_be_added_under_an_archived_parent()
    {
        _textiles.IsOpen = false;
        await _db.SaveChangesAsync();
        await Svc().SetCategoryArchivedAsync(_textiles.Id, true);
        var ex = await Assert.ThrowsAsync<ConflictException>(() => Svc().CreateCategoryAsync(Create("New", _textiles.Id)));
        Assert.Equal(ErrorCodes.CategoryParentArchived, ex.GetCode());
    }

    [Fact]
    public async Task Rename_changes_both_names_only()
    {
        var dto = await Svc().RenameCategoryAsync(_cotton.Id, new RenameCategoryRequest("قطن", "Cotton fabric"));
        Assert.Equal("قطن", dto.NameAr);
        Assert.Equal("Cotton fabric", dto.NameEn);
        Assert.Equal("COTTON", dto.Code);
    }

    [Fact]
    public async Task The_admin_sector_list_leaves_archived_sectors_out_unless_asked()
    {
        var sector = await Svc().CreateCategoryAsync(Create("Paper"));
        await Svc().SetCategoryArchivedAsync(sector.Id, true);
        var admin = new SectorAdminService(_db, _user, NullLogger<SectorAdminService>.Instance);

        Assert.DoesNotContain(await admin.ListAsync(), r => r.Id == sector.Id);
        Assert.True((await admin.ListAsync(default, includeArchived: true)).Single(r => r.Id == sector.Id).IsArchived);
    }

    [Theory]
    [InlineData(typeof(AdminCatalogController))]
    [InlineData(typeof(AdminSectorsController))]
    public void Only_a_system_admin_reaches_the_tree_endpoints(Type controller)
    {
        var attr = controller.GetCustomAttributes(typeof(AuthorizeAttribute), true).Cast<AuthorizeAttribute>().Single();
        Assert.Equal("SystemAdmin", attr.Policy);
        Assert.DoesNotContain(controller.GetMethods(), m => m.GetCustomAttributes(typeof(AllowAnonymousAttribute), true).Length > 0);
    }
}
