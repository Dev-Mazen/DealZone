namespace DealZone.Application.Common.Interfaces;

/// <summary>One governorate row as the API returns it (the UI picks the name by language).</summary>
public record GovernorateDto(string Code, string NameAr, string NameEn, string CountryCode, bool IsActive, int SortOrder);

/// <summary>
/// Read access to the Governorates table, cached in memory. Synchronous on purpose so validators can use it.
/// </summary>
public interface IGovernorateDirectory
{
    /// <summary>Active governorates (optionally of one country), in display order.</summary>
    IReadOnlyList<GovernorateDto> GetActive(string? countryCode = null);

    /// <summary>Maps a code, an Arabic/English name or an old spelling to a governorate (active or not); null if unknown.</summary>
    GovernorateDto? Resolve(string? nameOrCode);

    /// <summary>Drops the cache (call after an admin edits the table).</summary>
    void Invalidate();
}
