using System.Collections.Frozen;
using System.Reflection;
using System.Text.Json;

namespace DealZone.Application.Common.Localization;

/// <summary>
/// Server-side Arabic/English texts (notifications, emails, PDFs) loaded from the embedded
/// <c>Texts/backend_en.json</c> and <c>Texts/backend_ar.json</c>. Every key must exist in both
/// (enforced by a test). Placeholders use <c>{name}</c>.
/// </summary>
public static class BackendText
{
    public const string Arabic = "ar";
    public const string English = "en";

    private static readonly Lazy<FrozenDictionary<string, FrozenDictionary<string, string>>> Tables = new(Load);

    public static IReadOnlyDictionary<string, string> Table(string lang) => Tables.Value[Normalize(lang)];

    public static string Normalize(string? lang) =>
        lang is not null && lang.StartsWith("en", StringComparison.OrdinalIgnoreCase) ? English : Arabic;

    public static bool Has(string key) => Tables.Value[English].ContainsKey(key);

    public static string Get(string key, string? lang, IReadOnlyDictionary<string, string>? args = null)
    {
        var table = Tables.Value[Normalize(lang)];
        if (!table.TryGetValue(key, out var text) && !Tables.Value[English].TryGetValue(key, out text))
            return key;
        if (args is null) return text;
        var lang2 = Normalize(lang);
        foreach (var (rawName, value) in args)
        {
            // A per-language argument is written "name.ar" / "name.en" and fills {name} only for that language
            // (data such as a sector's own Arabic and English names).
            var name = rawName;
            if (rawName.EndsWith(".ar", StringComparison.Ordinal) || rawName.EndsWith(".en", StringComparison.Ordinal))
            {
                if (!rawName.EndsWith("." + lang2, StringComparison.Ordinal)) continue;
                name = rawName[..^3];
            }
            // A value written as "@some.key" is itself translated (e.g. "@orderStatus.Delivered").
            var rendered = value is { Length: > 1 } && value[0] == '@' ? Get(value[1..], lang) : value ?? string.Empty;
            text = text.Replace("{" + name + "}", rendered, StringComparison.Ordinal);
        }
        return text;
    }

    private static FrozenDictionary<string, FrozenDictionary<string, string>> Load()
    {
        var asm = typeof(BackendText).Assembly;
        return new Dictionary<string, FrozenDictionary<string, string>>
        {
            [English] = Read(asm, "backend_en.json"),
            [Arabic] = Read(asm, "backend_ar.json"),
        }.ToFrozenDictionary();
    }

    private static FrozenDictionary<string, string> Read(Assembly asm, string file)
    {
        var name = asm.GetManifestResourceNames().Single(n => n.EndsWith(file, StringComparison.Ordinal));
        using var stream = asm.GetManifestResourceStream(name)!;
        return JsonSerializer.Deserialize<Dictionary<string, string>>(stream)!.ToFrozenDictionary(StringComparer.Ordinal);
    }
}

/// <summary>A translatable text: an i18n key plus its placeholder values.</summary>
public sealed record LocalizedText(string Key, IReadOnlyDictionary<string, string>? Args = null)
{
    public string Render(string? lang) => BackendText.Get(Key, lang, Args);
}
