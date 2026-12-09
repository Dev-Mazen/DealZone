using DealZone.Domain.Common;

namespace DealZone.Domain.Geography;

/// <summary>
/// Initial rows of the Governorates table: the same 27 governorates the frontend used
/// (EgyptGovernorates / constants/governorates.js), with the old spellings as aliases.
/// After seeding, the table is the source of truth (add or deactivate rows as data).
/// </summary>
public static class GovernorateSeed
{
    private static readonly Dictionary<string, string> AliasesByCode = new()
    {
        ["faiyum"] = "Fayoum|Fayum",
        ["menofia"] = "Monufia|Menoufia",
        ["qaliubiya"] = "Qalyubia",
        ["assiut"] = "Asyut",
        ["kafr_el_sheikh"] = "Kafr el-Sheikh",
        ["matrouh"] = "Matruh",
    };

    public static IReadOnlyList<Governorate> Egypt { get; } = EgyptGovernorates.All
        .Select((g, i) => new Governorate
        {
            Code = g.Key,
            NameAr = g.NameAr,
            NameEn = g.NameEn,
            CountryCode = "EG",
            IsActive = true,
            SortOrder = (i + 1) * 10,
            Aliases = AliasesByCode.GetValueOrDefault(g.Key),
        })
        .ToList();
}
