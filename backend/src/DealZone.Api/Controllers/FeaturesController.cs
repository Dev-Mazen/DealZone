using System.Text.Json;
using DealZone.Application.Common.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

/// <summary>
/// Public, read-only feature flag state so the frontend can hide disabled features.
/// The API itself enforces the same flags with <c>[RequireFeature]</c>.
/// Route: /api/v1/features
/// </summary>
[Tags("Features")]
[AllowAnonymous]
public class FeaturesController : ApiControllerBase
{
    private readonly IFeatureFlags _featureFlags;

    public FeaturesController(IFeatureFlags featureFlags)
    {
        _featureFlags = featureFlags;
    }

    /// <summary>Effective state of all feature flags, keyed in camelCase (e.g. <c>directPurchase</c>).</summary>
    [HttpGet]
    [ProducesResponseType(typeof(IReadOnlyDictionary<string, bool>), StatusCodes.Status200OK)]
    public ActionResult<IReadOnlyDictionary<string, bool>> Get()
    {
        var flags = _featureFlags.GetAll()
            .ToDictionary(kv => JsonNamingPolicy.CamelCase.ConvertName(kv.Key), kv => kv.Value);
        return Ok(flags);
    }
}
