using Microsoft.AspNetCore.RateLimiting;
using DealZone.Api.Options;
using DealZone.Api.Infrastructure;
using DealZone.Application.Common.Features;
using DealZone.Application.Catalog.DTOs;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Purchasing.DTOs;
using DealZone.Domain.Exceptions;
using DealZone.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DealZone.Api.Controllers;

/// <summary>
/// Public read-only catalog endpoints for industrial raw materials, categories, and units of measure.
/// Route: /api/v1/catalog
/// </summary>
[Tags("Catalog")]
[Route("api/v1/catalog")]
public class CatalogController : ApiControllerBase
{
    private readonly ICatalogService _catalogService;

    public CatalogController(ICatalogService catalogService)
    {
        _catalogService = catalogService;
    }

    /// <summary>
    /// Get hierarchical raw material categories.
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.PublicRead)]
    [HttpGet("categories")]
    public async Task<IActionResult> GetCategories(
        [FromQuery] bool? marketplaceOnly,
        CancellationToken cancellationToken)
    {
        var result = await _catalogService.GetCategoriesAsync(includeInactive: false, cancellationToken);
        if (marketplaceOnly == true)
        {
            result = result.Where(c => c.IsMarketplaceAllowed).ToList();
        }
        return Ok(result);
    }

    /// <summary>
    /// Spec templates for the RFQ form. Visitors get open sectors only; a signed-in user also gets the templates of
    /// closed sectors (to place a waiting demand with the sector's own form).
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.PublicRead)]
    [HttpGet("sector-templates")]
    public async Task<IActionResult> GetSectorTemplates(
        [FromServices] DealZone.Application.Rfqs.DTOs.ISectorSpecTemplateService templates,
        CancellationToken cancellationToken)
        => Ok(await templates.ListAsync(includeClosed: User.Identity?.IsAuthenticated == true, cancellationToken));

    /// <summary>
    /// Get raw material category by ID.
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.PublicRead)]
    [HttpGet("categories/{id:guid}")]
    public async Task<IActionResult> GetCategoryById(Guid id, CancellationToken cancellationToken)
    {
        var result = await _catalogService.GetCategoryByIdAsync(id, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// Search, filter, and paginate industrial raw materials.
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.PublicRead)]
    [HttpGet("materials")]
    public async Task<IActionResult> GetMaterials(
        [FromQuery] CatalogMaterialFilter filter,
        CancellationToken cancellationToken)
    {
        var result = await _catalogService.GetMaterialsAsync(filter, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// Get material definition by ID.
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.PublicRead)]
    [HttpGet("materials/{id:guid}")]
    public async Task<IActionResult> GetMaterialById(Guid id, CancellationToken cancellationToken)
    {
        var result = await _catalogService.GetMaterialByIdAsync(id, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// Get active standard units of measure (ton, kg, liter, meter, piece, etc.).
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.PublicRead)]
    [HttpGet("units")]
    public async Task<IActionResult> GetUnits(CancellationToken cancellationToken)
    {
        var result = await _catalogService.GetUnitsAsync(includeInactive: false, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// Get unit of measure by ID.
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.PublicRead)]
    [HttpGet("units/{id:guid}")]
    public async Task<IActionResult> GetUnitById(Guid id, CancellationToken cancellationToken)
    {
        var result = await _catalogService.GetUnitByIdAsync(id, cancellationToken);
        return Ok(result);
    }

    // -------------------------------------------------------------------------
    // Direct Purchasing Catalog Products
    // -------------------------------------------------------------------------

    /// <summary>
    /// Get all products listed by the authenticated supplier company (including inactive/archived).
    /// For the supplier's own management screen — no marketplace filters applied.
    /// </summary>
    [Authorize(Policy = "SupplierSales")]
    [RequireFeature(FeatureFlagNames.ProductCatalog)]
    [HttpGet("products/mine")]
    public async Task<IActionResult> GetMyProducts(
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 100,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalogService.GetMyProductsAsync(pageNumber, pageSize, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// Search and filter eligible purchasable catalog products with prices and stock.
    /// Restricted to the three official marketplace categories (Textiles, Food, Metals).
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.PublicRead)]
    [RequireFeature(FeatureFlagNames.ProductCatalog)]
    [HttpGet("products")]
    public async Task<IActionResult> GetProducts(
        [FromQuery] CatalogProductFilter filter,
        CancellationToken cancellationToken)
    {
        var result = await _catalogService.GetProductsAsync(filter with { Spec = ParseSpecFilters(Request.Query) }, cancellationToken);
        return Ok(result);
    }

    /// <summary>Reads spec.&lt;key&gt;=value, spec.&lt;key&gt;.min and spec.&lt;key&gt;.max from the query string.</summary>
    internal static List<SpecFilterCriterion> ParseSpecFilters(IQueryCollection query)
    {
        var byKey = new Dictionary<string, (string? Value, decimal? Min, decimal? Max)>(StringComparer.OrdinalIgnoreCase);
        foreach (var (name, values) in query)
        {
            if (!name.StartsWith("spec.", StringComparison.OrdinalIgnoreCase)) continue;
            var raw = values.ToString().Trim();
            if (raw.Length == 0) continue;
            var rest = name[5..];
            var part = "value";
            foreach (var suffix in new[] { "min", "max" })
            {
                if (rest.EndsWith("." + suffix, StringComparison.OrdinalIgnoreCase))
                {
                    part = suffix;
                    rest = rest[..^(suffix.Length + 1)];
                    break;
                }
            }
            if (rest.Length == 0 || rest.Length > 64) continue;
            byKey.TryGetValue(rest, out var cur);
            decimal? num = decimal.TryParse(raw, System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out var n) ? n : null;
            byKey[rest] = part switch
            {
                "min" => (cur.Value, num ?? cur.Min, cur.Max),
                "max" => (cur.Value, cur.Min, num ?? cur.Max),
                _ => (raw, cur.Min, cur.Max),
            };
        }
        return byKey.Select(kv => new SpecFilterCriterion(kv.Key, kv.Value.Value, kv.Value.Min, kv.Value.Max)).ToList();
    }

    /// <summary>
    /// Get details of an eligible catalog product.
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.PublicRead)]
    [RequireFeature(FeatureFlagNames.ProductCatalog)]
    [HttpGet("products/{id:guid}")]
    public async Task<IActionResult> GetProductById(Guid id, CancellationToken cancellationToken)
    {
        var result = await _catalogService.GetProductByIdAsync(id, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// List a new catalog product available for direct purchasing (verified suppliers only).
    /// </summary>
    [Authorize(Policy = "SupplierSales")]
    [RequireFeature(FeatureFlagNames.ProductCatalog)]
    [HttpPost("products")]
    public async Task<IActionResult> CreateProduct(
        [FromBody] CreateCatalogProductRequest request,
        [FromServices] FluentValidation.IValidator<CreateCatalogProductRequest> validator,
        CancellationToken cancellationToken)
    {
        await DealZone.Application.Common.Validation.ValidationExtensions.ValidateAndThrowDomainAsync(validator, request, cancellationToken);
        var result = await _catalogService.CreateProductAsync(request, cancellationToken);
        return CreatedAtAction(nameof(GetProductById), new { id = result.Id }, result);
    }

    /// <summary>
    /// Update catalog product pricing, MOQ, or availability (supplier owner/sales only).
    /// </summary>
    [Authorize(Policy = "SupplierSales")]
    [RequireFeature(FeatureFlagNames.ProductCatalog)]
    [HttpPut("products/{id:guid}")]
    public async Task<IActionResult> UpdateProduct(
        Guid id,
        [FromBody] UpdateCatalogProductRequest request,
        [FromServices] FluentValidation.IValidator<UpdateCatalogProductRequest> validator,
        CancellationToken cancellationToken)
    {
        await DealZone.Application.Common.Validation.ValidationExtensions.ValidateAndThrowDomainAsync(validator, request, cancellationToken);
        var result = await _catalogService.UpdateProductAsync(id, request, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// Archive a catalog product.
    /// </summary>
    [Authorize(Policy = "SupplierSales")]
    [RequireFeature(FeatureFlagNames.ProductCatalog)]
    [HttpDelete("products/{id:guid}")]
    public async Task<IActionResult> DeleteProduct(Guid id, CancellationToken cancellationToken)
    {
        await _catalogService.DeleteProductAsync(id, cancellationToken);
        return NoContent();
    }

    /// <summary>
    /// Place a direct purchase order for this specific catalog product (convenience route).
    /// </summary>
    [Authorize(Policy = "BuyerProcurement")]
    [RequireFeature(FeatureFlagNames.DirectPurchase)]
    [HttpPost("products/{id:guid}/direct-purchase")]
    public async Task<IActionResult> DirectPurchaseProduct(
        Guid id,
        [FromBody] DealZone.Application.Purchasing.DTOs.CreateDirectPurchaseRequest request,
        [FromServices] IPurchasingService purchasingService,
        [FromServices] FluentValidation.IValidator<DealZone.Application.Purchasing.DTOs.CreateDirectPurchaseRequest> validator,
        CancellationToken cancellationToken)
    {
        if (request.CatalogProductId != Guid.Empty && request.CatalogProductId != id)
        {
            throw new DealZone.Application.Common.Exceptions.ValidationException(nameof(request.CatalogProductId), "Route product ID does not match request body product ID.");
        }

        var normalizedRequest = request with { CatalogProductId = id };
        await DealZone.Application.Common.Validation.ValidationExtensions.ValidateAndThrowDomainAsync(validator, normalizedRequest, cancellationToken);
        var result = await purchasingService.CreateDirectPurchaseAsync(normalizedRequest, cancellationToken);
        return CreatedAtAction("GetPurchaseById", "Purchases", new { id = result.Id }, result);
    }
}

