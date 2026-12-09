using DealZone.Domain.Geography;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace DealZone.Infrastructure.Services;

/// <summary>Maps a free-text governorate to its code in the Governorates table when writing (the text column is kept).</summary>
internal static class GovernorateCodes
{
    public static async Task<string?> ResolveAsync(DealZoneDbContext db, string? value, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var rows = await db.Governorates.AsNoTracking().ToListAsync(ct);
        return GovernorateMatcher.Match(rows, value)?.Code; // null when the table has no row for it (never a guess)
    }
}
