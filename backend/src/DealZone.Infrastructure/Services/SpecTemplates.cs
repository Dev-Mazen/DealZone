using System.Globalization;
using System.Text.Json;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Rfqs.DTOs;
using DealZone.Domain.Exceptions;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// Sector spec templates: parsing, the seeded drafts, and the one place that validates RFQ item spec values.
/// A template is stored as JSON on the root category (data, not code).
/// </summary>
internal static class SpecTemplates
{
    public const string TypeText = "text";
    public const string TypeNumber = "number";
    public const string TypeSelect = "select";
    public const string TypeUnit = "unit";

    public const int MaxTextLength = 200;

    /// <summary>Stored when the buyer picks "Not sure" on an optional field (the supplier suggests in the quote).</summary>
    public const string Unsure = "unsure";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static IReadOnlyList<SpecField> Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try { return JsonSerializer.Deserialize<List<SpecField>>(json, Json) ?? []; }
        catch (JsonException) { return []; }
    }

    public static string Serialize(IEnumerable<SpecField> fields) => JsonSerializer.Serialize(fields, Json);

    public static Dictionary<string, string>? ParseValues(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<Dictionary<string, string>>(json, Json); }
        catch (JsonException) { return null; }
    }

    public const string QuantityUnitKey = "quantityUnit";

    /// <summary>
    /// The one place that maps a template quantity-unit value to a UnitOfMeasure code
    /// (meter→m, kg→kg, ton→ton) with a display name used when no UnitOfMeasure row is linked.
    /// </summary>
    private static readonly Dictionary<string, (string Code, string NameAr, string NameEn)> QuantityUnits = new()
    {
        ["meter"] = ("m", "متر", "Metre"),
        ["kg"] = ("kg", "كيلوجرام", "Kilogram"),
        ["ton"] = ("ton", "طن", "Ton"),
    };

    /// <summary>UnitOfMeasure code for a template quantity-unit value, or null when unknown.</summary>
    public static string? UnitCodeForTemplateValue(string? value)
        => value != null && QuantityUnits.TryGetValue(value, out var u) ? u.Code : null;

    /// <summary>The unit stored in an item's spec values (never the legacy enum), or null when there is none.</summary>
    public static (string Code, string NameAr, string NameEn)? UnitFromSpecValues(string? valuesJson)
    {
        var values = ParseValues(valuesJson);
        return values != null && values.TryGetValue(QuantityUnitKey, out var v) && v != null && QuantityUnits.TryGetValue(v, out var u)
            ? u : null;
    }

    /// <summary>The root category (sector) of a category.</summary>
    public static async Task<(Guid Id, bool IsOpen, string? TemplateJson)?> RootOfAsync(DealZoneDbContext db, Guid categoryId, CancellationToken ct)
    {
        var rows = await db.MaterialCategories.AsNoTracking()
            .Select(c => new { c.Id, c.ParentCategoryId, c.IsOpen, c.SpecTemplateJson })
            .ToListAsync(ct);
        var byId = rows.ToDictionary(r => r.Id);
        if (!byId.TryGetValue(categoryId, out var current)) return null;
        for (var depth = 0; depth < 32 && current.ParentCategoryId.HasValue && byId.TryGetValue(current.ParentCategoryId.Value, out var parent); depth++)
            current = parent;
        return (current.Id, current.IsOpen, current.SpecTemplateJson);
    }

    /// <summary>Template fields per category id (of the owning sector), whatever the sector's open state.</summary>
    public static async Task<Dictionary<Guid, IReadOnlyList<SpecField>>> FieldsByCategoryAsync(
        DealZoneDbContext db, IEnumerable<Guid> categoryIds, CancellationToken ct)
    {
        var wanted = categoryIds.Distinct().ToList();
        var result = new Dictionary<Guid, IReadOnlyList<SpecField>>();
        if (wanted.Count == 0) return result;
        var rows = await db.MaterialCategories.AsNoTracking()
            .Select(c => new { c.Id, c.ParentCategoryId, c.SpecTemplateJson })
            .ToListAsync(ct);
        var byId = rows.ToDictionary(r => r.Id);
        foreach (var id in wanted)
        {
            if (!byId.TryGetValue(id, out var current)) continue;
            for (var depth = 0; depth < 32 && current.ParentCategoryId.HasValue && byId.TryGetValue(current.ParentCategoryId.Value, out var parent); depth++)
                current = parent;
            result[id] = Parse(current.SpecTemplateJson);
        }
        return result;
    }

    public static IReadOnlyList<SpecValueDisplay>? Display(string? valuesJson, IReadOnlyList<SpecField>? fields)
    {
        var values = ParseValues(valuesJson);
        if (values is null || values.Count == 0) return null;
        return values.Select(kv =>
        {
            var f = fields?.FirstOrDefault(x => x.Key == kv.Key);
            if (kv.Value == Unsure)
                return new SpecValueDisplay(kv.Key, f?.LabelEn, f?.LabelAr, kv.Value, "Not sure", "مش متأكد");
            var o = f?.Options?.FirstOrDefault(x => x.Value == kv.Value);
            return new SpecValueDisplay(kv.Key, f?.LabelEn, f?.LabelAr, kv.Value, o?.LabelEn, o?.LabelAr);
        }).ToList();
    }

    /// <summary>
    /// Validates the values an RFQ item sends against its sector's template and returns the JSON to store
    /// (known keys only). A closed sector uses its own template too (the demand is stored and waits for the sector).
    /// </summary>
    public static async Task<string?> ValidateAsync(
        DealZoneDbContext db, Guid categoryId, IReadOnlyDictionary<string, string>? values, CancellationToken ct)
    {
        var root = await RootOfAsync(db, categoryId, ct);
        if (root is null) return null;
        var fields = Parse(root.Value.TemplateJson);
        if (fields.Count == 0) return null;
        return Validate(fields, values);
    }

    /// <summary>
    /// The values a supplier changes with "I have an alternative": only keys the sector template knows (never the quantity unit),
    /// numbers must be positive. A template with no fields accepts any structurally valid key. Null when nothing valid is left.
    /// </summary>
    public static Dictionary<string, string>? CleanAlternative(IReadOnlyList<SpecField>? fields, IReadOnlyDictionary<string, string>? values)
    {
        if (values is null) return null;
        var clean = new Dictionary<string, string>();
        foreach (var (key, rawValue) in values)
        {
            var raw = rawValue?.Trim();
            if (string.IsNullOrEmpty(raw) || key == QuantityUnitKey) continue;
            var f = fields is { Count: > 0 } ? fields.FirstOrDefault(x => x.Key == key) : null;
            if (fields is { Count: > 0 } && f is null) continue;
            if (f?.Type == TypeNumber)
            {
                if (!decimal.TryParse(raw, NumberStyles.Number, CultureInfo.InvariantCulture, out var n) || n <= 0) continue;
                raw = n.ToString(CultureInfo.InvariantCulture);
            }
            else if (raw.Length > MaxTextLength) continue;
            clean[key] = raw;
        }
        return clean.Count == 0 ? null : clean;
    }

    /// <summary>
    /// Validates a product's template values. The unit field is left out: a product already has its own unit.
    /// Null or empty values store nothing (older products and API clients keep working).
    /// </summary>
    public static async Task<string?> ValidateForProductAsync(
        DealZoneDbContext db, Guid categoryId, IReadOnlyDictionary<string, string>? values, CancellationToken ct)
    {
        if (values is null || values.Count == 0) return null;
        var root = await RootOfAsync(db, categoryId, ct);
        if (root is null) return null;
        var fields = Parse(root.Value.TemplateJson).Where(f => f.Type != TypeUnit).ToList();
        return fields.Count == 0 ? null : Validate(fields, values);
    }

    public const string MaterialKey = "material";
    public const string GsmKey = "gsm";

    /// <summary>The marketplace spec filters: fabric material (exact) and a GSM range. No filter set matches everything.</summary>
    public static bool MatchesFilter(string? valuesJson, string? material, decimal? gsmMin, decimal? gsmMax)
    {
        var values = ParseValues(valuesJson);
        if (values is null) return false;
        if (!string.IsNullOrWhiteSpace(material) &&
            !(values.TryGetValue(MaterialKey, out var m) && string.Equals(m, material.Trim(), StringComparison.OrdinalIgnoreCase)))
            return false;
        if (gsmMin.HasValue || gsmMax.HasValue)
        {
            if (!values.TryGetValue(GsmKey, out var g) ||
                !decimal.TryParse(g, NumberStyles.Number, CultureInfo.InvariantCulture, out var gsm)) return false;
            if (gsmMin.HasValue && gsm < gsmMin.Value) return false;
            if (gsmMax.HasValue && gsm > gsmMax.Value) return false;
        }
        return true;
    }

    public static string? Validate(IReadOnlyList<SpecField> fields, IReadOnlyDictionary<string, string>? values)
    {
        var clean = new Dictionary<string, string>();
        foreach (var f in fields)
        {
            string? raw = null;
            values?.TryGetValue(f.Key, out raw);
            raw = raw?.Trim();
            if (string.IsNullOrEmpty(raw))
            {
                if (f.Required)
                    throw new ValidationException($"SpecValues.{f.Key}", $"'{f.LabelEn}' is required.", ErrorCodes.RfqSpecRequired);
                continue;
            }

            // "Not sure" is a valid answer for any optional field; a required one still needs a real value.
            if (raw == Unsure && !f.Required && f.Type != TypeUnit)
            {
                clean[f.Key] = Unsure;
                continue;
            }

            switch (f.Type)
            {
                case TypeNumber:
                    if (!decimal.TryParse(raw, NumberStyles.Number, CultureInfo.InvariantCulture, out var n) || n <= 0)
                        throw new ValidationException($"SpecValues.{f.Key}", $"'{f.LabelEn}' must be a positive number.", ErrorCodes.RfqSpecInvalid);
                    raw = n.ToString(CultureInfo.InvariantCulture);
                    break;
                case TypeSelect:
                    // Options speed things up but never lock the buyer in: any other text is the "Other" answer.
                    if (raw.Length > MaxTextLength)
                        throw new ValidationException($"SpecValues.{f.Key}", $"'{f.LabelEn}' is too long.", ErrorCodes.RfqSpecInvalid);
                    break;
                case TypeUnit:
                    if (f.Options is null || !f.Options.Any(o => o.Value == raw))
                        throw new ValidationException($"SpecValues.{f.Key}", $"'{f.LabelEn}' has an unknown option.", ErrorCodes.RfqSpecInvalid);
                    break;
                default:
                    if (raw.Length > MaxTextLength)
                        throw new ValidationException($"SpecValues.{f.Key}", $"'{f.LabelEn}' is too long.", ErrorCodes.RfqSpecInvalid);
                    break;
            }
            clean[f.Key] = raw;
        }
        return clean.Count == 0 ? null : JsonSerializer.Serialize(clean, Json);
    }

    // ---- seeded drafts (Metals and Food stay hidden while their sector is closed) ----

    private static SpecOption O(string v, string en, string ar) => new(v, en, ar);

    /// <summary>
    /// Only fabric type and the quantity unit are required: many small buyers do not know the GSM, width or
    /// exact colour, and the supplier can suggest them in the quote. <paramref name="softRequired"/> = true is the
    /// earlier draft (everything required), kept to recognise an untouched stored template.
    /// </summary>
    private static string TextilesDefault(bool softRequired) => Serialize([
        new("fabricType", TypeSelect, true, "Fabric type", "نوع القماش",
            [O("woven", "Woven", "منسوج"), O("knitted", "Knitted", "تريكو"), O("nonwoven", "Non-woven", "غير منسوج")]),
        new("material", TypeSelect, softRequired, "Material", "الخامة",
            [O("cotton", "Cotton", "قطن"), O("polyester", "Polyester", "بوليستر"), O("viscose", "Viscose", "فيسكوز"),
             O("blend", "Blend", "خليط"), O("other", "Other", "أخرى")]),
        new("gsm", TypeNumber, softRequired, "Weight (GSM)", "الوزن (جم/م٢)"),
        new("width", TypeNumber, softRequired, "Width (cm)", "العرض (سم)"),
        new("colour", TypeText, softRequired, "Colour", "اللون"),
        new("quantityUnit", TypeUnit, true, "Quantity unit", "وحدة الكمية",
            [O("meter", "Metre", "متر"), O("kg", "Kilogram", "كيلوجرام")])
    ]);

    /// <summary>
    /// The stored textiles template if it is still the untouched earlier draft (all fields required) becomes the
    /// relaxed default; an admin-edited template is returned unchanged.
    /// </summary>
    public static string? RelaxLegacyTextiles(string? storedJson)
        => storedJson == TextilesDefault(softRequired: true) ? TextilesDefault(softRequired: false) : storedJson;

    /// <summary>
    /// Metals and Food (round two): a waiting buyer should not be stopped by a long form, so only the main identifier
    /// (form / product) and the quantity unit are required; the rest is optional. <paramref name="softRequired"/> = true
    /// is the earlier draft, kept to recognise an untouched stored template.
    /// </summary>
    private static string MetalsDefault(bool softRequired) => Serialize([
        new("grade", TypeText, softRequired, "Grade", "الدرجة"),
        new("form", TypeSelect, true, "Form", "الشكل",
            [O("rebar", "Rebar", "حديد تسليح"), O("sheet", "Sheet", "ألواح"), O("coil", "Coil", "لفائف"),
             O("bar", "Bar", "قضبان"), O("pipe", "Pipe", "مواسير"), O("section", "Section", "قطاعات")]),
        new("size", TypeNumber, softRequired, "Thickness / diameter (mm)", "السُمك / القطر (مم)"),
        new("quantityUnit", TypeUnit, true, "Quantity unit", "وحدة الكمية",
            [O("ton", "Ton", "طن"), O("kg", "Kilogram", "كيلوجرام")])
    ]);

    private static string FoodDefault(bool softRequired) => Serialize([
        new("product", TypeText, true, "Product", "المنتج"),
        new("grade", TypeText, false, "Specification / grade", "المواصفة / الدرجة"),
        new("packaging", TypeSelect, softRequired, "Packaging", "التعبئة",
            [O("bulk", "Bulk", "سائب"), O("bag", "Bags", "أكياس"), O("carton", "Cartons", "كراتين"), O("drum", "Drums", "براميل")]),
        new("quantityUnit", TypeUnit, true, "Quantity unit", "وحدة الكمية",
            [O("kg", "Kilogram", "كيلوجرام"), O("ton", "Ton", "طن")])
    ]);

    /// <summary>An untouched earlier draft of any sector template becomes the relaxed default; an admin-edited one is returned unchanged.</summary>
    public static string? RelaxLegacy(string sectorCode, string? storedJson) => sectorCode.ToUpperInvariant() switch
    {
        "TEXTILES" => RelaxLegacyTextiles(storedJson),
        "METALS" => storedJson == MetalsDefault(softRequired: true) ? MetalsDefault(softRequired: false) : storedJson,
        "FOOD" => storedJson == FoodDefault(softRequired: true) ? FoodDefault(softRequired: false) : storedJson,
        _ => storedJson,
    };

    public static string? DefaultFor(string sectorCode) => sectorCode.ToUpperInvariant() switch
    {
        "TEXTILES" => TextilesDefault(softRequired: false),
        "METALS" => MetalsDefault(softRequired: false),
        "FOOD" => FoodDefault(softRequired: false),
        _ => null
    };
}

/// <summary>Reads templates for the public form (open sectors only) and the admin (all sectors).</summary>
public class SectorSpecTemplateService : ISectorSpecTemplateService
{
    private readonly DealZoneDbContext _db;
    public SectorSpecTemplateService(DealZoneDbContext db) => _db = db;

    public async Task<IReadOnlyList<SectorSpecTemplate>> ListAsync(bool includeClosed, CancellationToken cancellationToken = default)
    {
        var roots = await _db.MaterialCategories.AsNoTracking()
            .Where(c => c.ParentCategoryId == null && !c.IsArchived && c.SpecTemplateJson != null && (includeClosed || c.IsOpen))
            .OrderBy(c => c.DisplayOrder)
            .Select(c => new { c.Id, c.Code, c.IsOpen, c.SpecTemplateJson })
            .ToListAsync(cancellationToken);
        return roots
            .Select(c => new SectorSpecTemplate(c.Id, c.Code, c.IsOpen, SpecTemplates.Parse(c.SpecTemplateJson)))
            .Where(t => t.Fields.Count > 0)
            .ToList();
    }
}
