namespace DealZone.Application.Common.Interfaces;

/// <summary>
/// Read-only access to feature flags. Unknown or missing flags are OFF.
/// </summary>
public interface IFeatureFlags
{
    bool IsEnabled(string name);

    /// <summary>Effective state of every known flag (dependencies applied).</summary>
    IReadOnlyDictionary<string, bool> GetAll();
}
