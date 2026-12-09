using DealZone.Application.Common.Localization;
using DealZone.Domain.Notifications;
using DealZone.Infrastructure.Services;

namespace DealZone.IntegrationTests.Localization;

/// <summary>Permanent bilingual rule on the server side: every backend text exists in Arabic and English.</summary>
public class BackendTextTests
{
    [Fact]
    public void EveryKeyExistsInBothLanguages()
    {
        var en = BackendText.Table("en").Keys.ToHashSet();
        var ar = BackendText.Table("ar").Keys.ToHashSet();
        Assert.Empty(en.Except(ar));
        Assert.Empty(ar.Except(en));
    }

    [Fact]
    public void NoEmptyText_AndArabicContainsArabicLetters()
    {
        foreach (var (key, value) in BackendText.Table("en")) Assert.False(string.IsNullOrWhiteSpace(value), key);
        // The brand slogan stays in English in both languages (CLAUDE.md "Brand").
        var englishByDesign = new HashSet<string> { "po.slogan" };
        foreach (var (key, value) in BackendText.Table("ar").Where(kv => !englishByDesign.Contains(kv.Key)))
            Assert.True(value.Any(c => c is >= '؀' and <= 'ۿ'), $"ar:{key} has no Arabic letters");
    }

    [Fact]
    public void PlaceholdersMatchBetweenLanguages()
    {
        static string[] Holes(string s) => System.Text.RegularExpressions.Regex.Matches(s, @"\{(\w+)\}").Select(m => m.Groups[1].Value).Order().ToArray();
        foreach (var (key, en) in BackendText.Table("en"))
            Assert.Equal(Holes(en), Holes(BackendText.Table("ar")[key]));
    }

    [Theory]
    [InlineData("en-US", "en")]
    [InlineData("ar-EG", "ar")]
    [InlineData(null, "ar")]
    [InlineData("fr", "ar")]
    public void NormalizesLanguage(string? header, string expected) => Assert.Equal(expected, BackendText.Normalize(header));

    [Fact]
    public void TemplatedNotification_RendersInReaderLanguage_LegacyKeepsStoredText()
    {
        var n = Notification.Create(Guid.NewGuid(), NotificationType.RfqPublished, "stored", "stored msg");
        n.TemplateKey = "notif.rfqPublished";
        n.TemplateArgsJson = "{\"title\":\"Cotton\",\"number\":\"RFQ-1\"}";

        var en = NotificationService.ToResponse(n, "en");
        var ar = NotificationService.ToResponse(n, "ar");
        Assert.Contains("Cotton", en.Message);
        Assert.Contains("RFQ-1", ar.Message);
        Assert.DoesNotContain(en.Title, ar.Title);
        Assert.Contains(ar.Title, BackendText.Get("notif.rfqPublished.title", "ar"));

        var legacy = Notification.Create(Guid.NewGuid(), NotificationType.RfqPublished, "قديم", "نص قديم");
        Assert.Equal("قديم", NotificationService.ToResponse(legacy, "en").Title);
    }
}
