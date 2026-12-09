using DealZone.Application.Common.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

/// <summary>
/// Governorates from the Governorates table (data, not code). Used by registration, RFQ, search, profile and quotes.
/// Route: /api/v1/governorates
/// </summary>
[Tags("Reference data")]
[AllowAnonymous]
public class GovernoratesController : ApiControllerBase
{
    private readonly IGovernorateDirectory _governorates;

    public GovernoratesController(IGovernorateDirectory governorates) => _governorates = governorates;

    /// <summary>Active governorates in display order; filter by ISO country code (default: all countries).</summary>
    [HttpGet]
    [ResponseCache(Duration = 600, Location = ResponseCacheLocation.Any)]
    [ProducesResponseType(typeof(IReadOnlyList<GovernorateDto>), StatusCodes.Status200OK)]
    public ActionResult<IReadOnlyList<GovernorateDto>> Get([FromQuery] string? country = null)
        => Ok(_governorates.GetActive(string.IsNullOrWhiteSpace(country) ? null : country.Trim()));
}
