using DealZone.Application.Common.Features;
using DealZone.Application.Common.Interfaces;
using Microsoft.Extensions.Configuration;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// Feature flags backed by configuration (appsettings / environment variables).
/// Values are read on every call so configuration reloads take effect.
/// </summary>
public class ConfigurationFeatureFlags : IFeatureFlags
{
    private readonly IConfiguration _configuration;

    public ConfigurationFeatureFlags(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public bool IsEnabled(string name)
        => FeatureFlagEvaluator.IsEnabled(name, ReadRaw);

    public IReadOnlyDictionary<string, bool> GetAll()
        => FeatureFlagNames.All.ToDictionary(name => name, IsEnabled);

    private string? ReadRaw(string name)
        => _configuration[$"{FeatureFlagNames.SectionName}:{name}"];
}
