using System.Text;
using DealZone.Domain.Catalog;
using DealZone.Infrastructure.Seeding;

namespace DealZone.IntegrationTests.Catalog;

/// <summary>Category Arabic text corrupted by a non-UTF-8 seed run is detected and repaired from the seed source.</summary>
public class ArabicTextRepairTests
{
    private static string Corrupt(string s)
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        return Encoding.GetEncoding(1252).GetString(Encoding.UTF8.GetBytes(s));
    }

    [Fact]
    public void DetectsUtf8ReadAsWindows1252_ForEverySeededDescription()
    {
        foreach (var def in MarketplaceCategories.Definitions.Values)
        {
            Assert.True(ArabicTextRepair.IsMojibake(Corrupt(def.DescriptionAr)));
            Assert.True(ArabicTextRepair.IsMojibake(Corrupt(def.NameAr)));
        }
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("الألياف والخيوط والأقمشة")]
    [InlineData("Industrial fibers, yarns")]
    public void LeavesProperTextAlone(string? text)
    {
        Assert.False(ArabicTextRepair.IsMojibake(text));
    }

    [Fact]
    public void BaselineSeedScript_IsUtf8WithBom_AndSetsQuotedIdentifier()
    {
        var dir = AppContext.BaseDirectory;
        while (dir is not null && !Directory.Exists(Path.Combine(dir, "src"))) dir = Path.GetDirectoryName(dir);
        var path = Path.Combine(dir!, "src", "DealZone.Infrastructure", "Persistence", "Scripts", "DealZone_Production_Baseline_Seed.sql");
        var bytes = File.ReadAllBytes(path);
        Assert.True(bytes.Length > 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF, "seed script must start with a UTF-8 BOM");
        Assert.Contains("SET QUOTED_IDENTIFIER ON", Encoding.UTF8.GetString(bytes));
    }
}
