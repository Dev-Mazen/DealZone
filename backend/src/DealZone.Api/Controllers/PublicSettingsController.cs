using DealZone.Infrastructure.Options;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace DealZone.Api.Controllers;

/// <summary>Non-secret settings the frontend needs to show estimates. The server still computes every amount.</summary>
/// <param name="VatRate">VAT added to a direct order's goods price, as a fraction (0 = none), from <c>PricingSettings:DirectOrderVatRate</c>.</param>
/// <param name="Currency">Platform currency code, from <c>Platform:Currency</c>.</param>
public record PublicSettingsResponse(decimal VatRate, string Currency = "EGP");

/// <summary>
/// P2 L-08: public read-only settings so the UI never hard-codes a configurable value.
/// Route: /api/v1/settings/public
/// </summary>
[Tags("Settings")]
[AllowAnonymous]
[Route("api/v1/settings")]
public class PublicSettingsController : ApiControllerBase
{
    private readonly IOptions<PricingSettings> _pricing;
    private readonly IOptions<PlatformSettings> _platform;

    public PublicSettingsController(IOptions<PricingSettings> pricing, IOptions<PlatformSettings> platform)
    {
        _pricing = pricing;
        _platform = platform;
    }

    [HttpGet("public")]
    [ProducesResponseType(typeof(PublicSettingsResponse), StatusCodes.Status200OK)]
    public ActionResult<PublicSettingsResponse> Get() => Ok(new PublicSettingsResponse(_pricing.Value.DirectOrderVatRate, _platform.Value.CurrencyOr(null)));
}
