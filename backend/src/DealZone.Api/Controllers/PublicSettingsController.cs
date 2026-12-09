using DealZone.Infrastructure.Options;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace DealZone.Api.Controllers;

/// <summary>Non-secret settings the frontend needs to show estimates. The server still computes every amount.</summary>
/// <param name="VatRate">VAT as a fraction (0.14 = 14%), from <c>PricingSettings:VatRate</c>.</param>
public record PublicSettingsResponse(decimal VatRate);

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

    public PublicSettingsController(IOptions<PricingSettings> pricing)
    {
        _pricing = pricing;
    }

    [HttpGet("public")]
    [ProducesResponseType(typeof(PublicSettingsResponse), StatusCodes.Status200OK)]
    public ActionResult<PublicSettingsResponse> Get() => Ok(new PublicSettingsResponse(_pricing.Value.VatRate));
}
