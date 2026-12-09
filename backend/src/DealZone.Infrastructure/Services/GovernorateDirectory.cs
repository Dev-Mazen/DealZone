using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Geography;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace DealZone.Infrastructure.Services;

public class GovernorateDirectory : IGovernorateDirectory
{
    internal const string CacheKey = "dz:governorates";
    private static readonly TimeSpan Ttl = TimeSpan.FromMinutes(10);
    private readonly DealZoneDbContext _db;
    private readonly IMemoryCache _cache;

    public GovernorateDirectory(DealZoneDbContext db, IMemoryCache cache)
    {
        _db = db;
        _cache = cache;
    }

    private IReadOnlyList<Governorate> All()
    {
        if (_cache.TryGetValue(CacheKey, out IReadOnlyList<Governorate>? cached) && cached is not null) return cached;
        IReadOnlyList<Governorate> rows = _db.Governorates.AsNoTracking().OrderBy(g => g.SortOrder).ThenBy(g => g.Code).ToList();
        // An empty table only happens before the migration/seed ran (e.g. an in-memory test DB): use the seed rows, don't cache.
        if (rows.Count == 0) return GovernorateSeed.Egypt;
        _cache.Set(CacheKey, rows, Ttl);
        return rows;
    }

    private static GovernorateDto ToDto(Governorate g) => new(g.Code, g.NameAr, g.NameEn, g.CountryCode, g.IsActive, g.SortOrder);

    public IReadOnlyList<GovernorateDto> GetActive(string? countryCode = null) => All()
        .Where(g => g.IsActive && (countryCode == null || string.Equals(g.CountryCode, countryCode, StringComparison.OrdinalIgnoreCase)))
        .Select(ToDto)
        .ToList();

    public GovernorateDto? Resolve(string? nameOrCode)
    {
        var g = GovernorateMatcher.Match(All(), nameOrCode);
        return g is null ? null : ToDto(g);
    }

    public void Invalidate() => _cache.Remove(CacheKey);
}
