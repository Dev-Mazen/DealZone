using DealZone.Application.Common.Features;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Companies.DTOs;
using Microsoft.Extensions.Configuration;

namespace DealZone.Infrastructure.Services;

/// <summary>Reads the supplier industry sector list from configuration.</summary>
public class ConfigurationIndustrySectorCatalog : IIndustrySectorCatalog
{
    public const string SectionName = "SupplierDirectory:IndustrySectors";

    private readonly IConfiguration _configuration;
    private readonly IFeatureFlags _featureFlags;

    public ConfigurationIndustrySectorCatalog(IConfiguration configuration, IFeatureFlags featureFlags)
    {
        _configuration = configuration;
        _featureFlags = featureFlags;
    }

    public IReadOnlyList<IndustrySectorResponse> GetVisible()
    {
        var options = _configuration.GetSection(SectionName).Get<List<IndustrySectorOption>>() ?? [];
        return IndustrySectorFilter.Visible(options, _featureFlags.IsEnabled(FeatureFlagNames.OffScopeSupplierSectors));
    }
}
