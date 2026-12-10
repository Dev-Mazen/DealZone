using DealZone.Application.Common.Email;
using DealZone.Application.Common.Features;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Localization;
using DealZone.Domain.Identity;
using DealZone.Domain.Notifications;
using DealZone.Infrastructure.BackgroundJobs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Privacy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using MsOptions = Microsoft.Extensions.Options.Options;

namespace DealZone.IntegrationTests.Notifications;

/// <summary>Notification e-mails: templates (AR/EN), contact-data filter, outbox retry + dedupe, failure isolation, legacy mapping.</summary>
public class EmailNotificationTests
{
    private sealed class Flags(params string[] on) : IFeatureFlags
    {
        public bool IsEnabled(string name) => on.Contains(name);
        public IReadOnlyDictionary<string, bool> GetAll() => FeatureFlagNames.All.ToDictionary(n => n, IsEnabled);
    }

    private sealed class ThrowingFlags : IFeatureFlags
    {
        public bool IsEnabled(string name) => throw new InvalidOperationException("flags are down");
        public IReadOnlyDictionary<string, bool> GetAll() => throw new InvalidOperationException();
    }

    private sealed class FakeSender : IEmailSender
    {
        public List<OutgoingEmail> Sent { get; } = [];
        public bool Fail { get; set; }
        public Task SendAsync(OutgoingEmail email, CancellationToken cancellationToken = default)
        {
            if (Fail) throw new InvalidOperationException("smtp down");
            Sent.Add(email);
            return Task.CompletedTask;
        }
    }

    private static readonly Flags EmailOn = new(FeatureFlagNames.EmailNotifications);
    private readonly DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly FixedClock _clock = new();

    private EmailDeliveryGate Gate(IFeatureFlags? flags = null, bool transport = true) => new(flags ?? EmailOn, transport);

    private EmailOutboxEnqueuer Enqueuer(EmailDeliveryGate? gate = null) =>
        new(_db, gate ?? Gate(), _clock, NullLogger<EmailOutboxEnqueuer>.Instance);

    private NotificationService Notifications(IEmailOutboxEnqueuer? enqueuer = null) =>
        new(_db, new FakeCurrentUser(), _clock, NullLogger<NotificationService>.Instance, enqueuer ?? Enqueuer());

    private EmailOutboxProcessor Processor(IEmailSender sender, EmailDeliveryGate? gate = null, BackgroundJobOptions? jobs = null) =>
        new(_db, sender, gate ?? Gate(), _clock, MsOptions.Create(jobs ?? new BackgroundJobOptions { EmailOutboxMaxAttempts = 3, EmailOutboxBaseDelaySeconds = 60 }),
            MsOptions.Create(new SmtpSettings { FrontendBaseUrl = "https://site.test" }), NullLogger<EmailOutboxProcessor>.Instance);

    private async Task<User> AddUserAsync(string lang = "ar", bool confirmed = true)
    {
        var u = new User { Email = $"u{Guid.NewGuid():N}@example.test", FullName = "U", PreferredLanguage = lang, IsEmailConfirmed = confirmed };
        _db.Users.Add(u);
        await _db.SaveChangesAsync();
        return u;
    }

    private static LocalizedText Quote() => new("notif.legacy.offerReceived", new Dictionary<string, string>
    {
        ["company"] = "Nile Textiles", ["offer"] = "OFF-1", ["rfq"] = "RFQ-2026-000123",
    });

    // ---------- templates ----------

    [Fact]
    public void Template_RendersInBothLanguages_WithLink_AndRtlForArabic()
    {
        var q = Quote();
        var en = NotificationEmailRenderer.Render(q.Key, q.Args, "en", "https://site.test/rfqs/1");
        var ar = NotificationEmailRenderer.Render(q.Key, q.Args, "ar", "https://site.test/rfqs/1");

        Assert.Contains("New quote received", en.Subject);
        Assert.Contains("Nile Textiles", en.TextBody);
        Assert.Contains("dir=\"ltr\"", en.HtmlBody);
        Assert.Contains("وصل عرض سعر جديد", ar.Subject);
        Assert.Contains("dir=\"rtl\"", ar.HtmlBody);
        Assert.Contains("https://site.test/rfqs/1", en.TextBody);
        Assert.Contains("https://site.test/rfqs/1", ar.HtmlBody);
        Assert.NotEqual(en.Subject, ar.Subject);
    }

    [Fact]
    public void UnknownTemplate_FallsBackToGenericText_NotTheStoredText()
    {
        var mail = NotificationEmailRenderer.Render(null, null, "en", "https://site.test/notifications");
        Assert.Contains("new notification", mail.Subject);
        var unknown = NotificationEmailRenderer.Render("notif.does.not.exist", null, "ar", "https://site.test/notifications");
        Assert.Contains("إشعار جديد", unknown.Subject);
    }

    // ---------- contact-data filter ----------

    [Theory]
    [InlineData("call 01012345678 now")]
    [InlineData("call +20 100 123 4567 now")]
    [InlineData("اتصل ٠١٠١٢٣٤٥٦٧٨ دلوقتي")]
    [InlineData("mail me at buyer.name@example.com please")]
    [InlineData("chat https://wa.me/201012345678 now")]
    [InlineData("see www.example.com/page")]
    public void Scrub_RemovesContactData(string text)
    {
        var clean = EmailContentSanitizer.Scrub(text);
        Assert.Contains(EmailContentSanitizer.Mask, clean);
        Assert.DoesNotContain("0101234", clean);
        Assert.DoesNotContain("@example", clean);
        Assert.DoesNotContain("wa.me", clean);
        Assert.DoesNotContain("www.", clean);
        Assert.DoesNotContain("٠١٠١", clean);
        Assert.DoesNotContain("100 123", clean);
    }

    [Fact]
    public void Scrub_KeepsDealAndRfqNumbers()
    {
        const string text = "Deal DZ-0001 for RFQ-2026-000123, quantity 5,000 metres";
        Assert.Equal(text, EmailContentSanitizer.Scrub(text));
    }

    [Theory]
    [InlineData("en")]
    [InlineData("ar")]
    public void RenderedEmail_NeverContainsAPhoneOrEmail_EvenIfTheReasonDoes(string lang)
    {
        var args = new Dictionary<string, string> { ["number"] = "DZ-0007", ["reason"] = "call me on 01234567890 or x@y.com" };
        var mail = NotificationEmailRenderer.Render("notif.legacy.dealCancelled", args, lang, "https://site.test/deals/1");
        foreach (var part in new[] { mail.Subject, mail.TextBody, mail.HtmlBody })
        {
            Assert.DoesNotContain("01234567890", part);
            Assert.DoesNotContain("x@y.com", part);
        }
        Assert.Contains("DZ-0007", mail.TextBody);
    }

    // ---------- outbox: enqueue, dedupe, switches ----------

    [Fact]
    public async Task EmailedEvent_QueuesOneRow_WithLinkAndTemplate_NoAddress()
    {
        var user = await AddUserAsync();
        var dealId = Guid.NewGuid();
        await Notifications().CreateLocalizedNotificationAsync(user.Id, NotificationType.DealStatusChanged,
            new LocalizedText("notif.orderStatusChanged", new Dictionary<string, string> { ["number"] = "DZ-0001", ["status"] = "@orderStatus.Confirmed" }),
            "Deal", dealId, "k1");

        var row = await _db.EmailOutbox.SingleAsync();
        Assert.Equal(EmailOutboxStatus.Pending, row.Status);
        Assert.Equal($"/deals/{dealId}", row.LinkPath);
        Assert.Equal("notif.orderStatusChanged", row.TemplateKey);
        Assert.DoesNotContain("@example", row.TemplateArgsJson ?? "");
    }

    [Fact]
    public async Task SameEvent_IsQueuedOnce()
    {
        var user = await AddUserAsync();
        var enqueuer = Enqueuer();
        var n = Notification.Create(user.Id, NotificationType.OfferSubmitted, "t", "m", "Rfq", Guid.NewGuid(), "same-key");
        await enqueuer.EnqueueAsync([n]);
        await enqueuer.EnqueueAsync([n]);
        var again = Notification.Create(user.Id, NotificationType.OfferSubmitted, "t", "m", "Rfq", Guid.NewGuid(), "same-key");
        await enqueuer.EnqueueAsync([again]);
        Assert.Equal(1, await _db.EmailOutbox.CountAsync());
    }

    [Fact]
    public async Task NonEmailedType_AndSwitchedOff_QueueNothing()
    {
        var user = await AddUserAsync();
        await Enqueuer().EnqueueAsync([Notification.Create(user.Id, NotificationType.ReviewReceived, "t", "m", "Review", Guid.NewGuid(), "r1")]);
        Assert.Empty(_db.EmailOutbox);

        var offFlag = Enqueuer(Gate(new Flags()));
        await offFlag.EnqueueAsync([Notification.Create(user.Id, NotificationType.OfferSubmitted, "t", "m", "Rfq", Guid.NewGuid(), "o1")]);
        Assert.Empty(_db.EmailOutbox);

        var noConfig = Enqueuer(Gate(EmailOn, transport: false)); // flag ON but no SMTP host and not development
        await noConfig.EnqueueAsync([Notification.Create(user.Id, NotificationType.OfferSubmitted, "t", "m", "Rfq", Guid.NewGuid(), "o2")]);
        Assert.Empty(_db.EmailOutbox);
    }

    [Theory]
    [InlineData(NotificationType.OfferSubmitted)]
    [InlineData(NotificationType.DealStatusChanged)]
    [InlineData(NotificationType.DealConfirmationReceived)]
    [InlineData(NotificationType.PaymentReceiptUploaded)]
    [InlineData(NotificationType.PaymentReceiptNotReceived)]
    [InlineData(NotificationType.ShipmentStatusChanged)]
    [InlineData(NotificationType.DealDisputeOpened)]
    [InlineData(NotificationType.DealDisputeResolved)]
    [InlineData(NotificationType.RfqReceived)]
    public void RequiredEvents_AreEmailed(NotificationType type) => Assert.True(EmailEventPolicy.ShouldEmail(type));

    // ---------- the main operation never breaks ----------

    [Fact]
    public async Task NotificationIsCreated_EvenWhenEmailQueuingBreaks()
    {
        var user = await AddUserAsync();
        // The gate itself throws (worst case): the enqueuer swallows it.
        var broken = Enqueuer(Gate(new ThrowingFlags()));
        await Notifications(broken).CreateNotificationAsync(user.Id, NotificationType.OfferSubmitted, "New Offer Received",
            "Supplier 'A' submitted offer O-1 for RFQ R-1.", "Offer", Guid.NewGuid(), "x1");
        Assert.Equal(1, await _db.Notifications.CountAsync());
        Assert.Empty(_db.EmailOutbox);
    }

    [Fact]
    public async Task NotificationIsCreated_EvenWhenTheEnqueuerThrows()
    {
        var user = await AddUserAsync();
        await Notifications(new ThrowingEnqueuer()).CreateNotificationAsync(user.Id, NotificationType.OfferSubmitted, "t", "m", "Rfq", Guid.NewGuid(), "x2");
        Assert.Equal(1, await _db.Notifications.CountAsync());
    }

    private sealed class ThrowingEnqueuer : IEmailOutboxEnqueuer
    {
        public Task EnqueueAsync(IReadOnlyCollection<Notification> notifications, CancellationToken cancellationToken = default)
            => throw new InvalidOperationException("boom");
    }

    // ---------- sending: language, retry, give up ----------

    private async Task QueueAsync(Guid userId, string key = "e1")
    {
        await Enqueuer().EnqueueAsync([Notification.Create(userId, NotificationType.OfferSubmitted, "t", "m", "Rfq", Guid.NewGuid(), key)
            .WithTemplate(Quote())]);
    }

    [Fact]
    public async Task Send_UsesTheUsersLanguage_AndMarksSent()
    {
        var ar = await AddUserAsync("ar");
        var en = await AddUserAsync("en");
        await QueueAsync(ar.Id, "a");
        await QueueAsync(en.Id, "b");
        var sender = new FakeSender();
        var sent = await Processor(sender).ProcessAsync();

        Assert.Equal(2, sent);
        Assert.Contains("وصل عرض سعر جديد", sender.Sent.Single(m => m.To == ar.Email).Subject);
        Assert.Contains("New quote received", sender.Sent.Single(m => m.To == en.Email).Subject);
        Assert.All(_db.EmailOutbox, r => Assert.Equal(EmailOutboxStatus.Sent, r.Status));
        Assert.All(sender.Sent, m => Assert.Contains("https://site.test/rfqs/", m.TextBody));
    }

    [Fact]
    public async Task EnglishUser_GetsAFullyEnglishEmail_FromNotificationToSender()
    {
        var user = await AddUserAsync("en");
        var dealId = Guid.NewGuid();
        await Notifications().CreateLocalizedNotificationAsync(user.Id, NotificationType.DealStatusChanged,
            new LocalizedText("notif.orderStatusChanged", new Dictionary<string, string> { ["number"] = "DZ-0001", ["status"] = "@orderStatus.Confirmed" }),
            "Deal", dealId, "en-1");

        var sender = new FakeSender();
        Assert.Equal(1, await Processor(sender).ProcessAsync());

        var mail = sender.Sent.Single();
        Assert.Equal(user.Email, mail.To);
        Assert.Contains("dir=\"ltr\"", mail.HtmlBody);
        Assert.DoesNotContain("dir=\"rtl\"", mail.HtmlBody);
        Assert.Contains("DZ-0001", mail.TextBody);
        Assert.Contains($"https://site.test/deals/{dealId}", mail.TextBody);
        foreach (var part in new[] { mail.Subject, mail.TextBody, mail.HtmlBody })
            Assert.DoesNotMatch("[؀-ۿ]", part); // no Arabic letters anywhere
    }

    [Fact]
    public async Task Failure_RetriesWithGrowingDelay_ThenGivesUp()
    {
        var user = await AddUserAsync();
        await QueueAsync(user.Id);
        var sender = new FakeSender { Fail = true };
        var processor = Processor(sender); // base 60s, max 3 attempts

        await processor.ProcessAsync();
        var row = await _db.EmailOutbox.SingleAsync();
        Assert.Equal(EmailOutboxStatus.Pending, row.Status);
        Assert.Equal(1, row.Attempts);
        Assert.Equal(_clock.UtcNow.AddSeconds(60), row.NextAttemptAtUtc);

        // Not due yet: nothing is attempted.
        await processor.ProcessAsync();
        Assert.Equal(1, row.Attempts);

        _clock.UtcNow = _clock.UtcNow.AddSeconds(61);
        await processor.ProcessAsync();
        Assert.Equal(2, row.Attempts);
        Assert.Equal(_clock.UtcNow.AddSeconds(120), row.NextAttemptAtUtc); // delay doubled

        _clock.UtcNow = _clock.UtcNow.AddSeconds(121);
        await processor.ProcessAsync();
        Assert.Equal(EmailOutboxStatus.Failed, row.Status);
        Assert.Equal(3, row.Attempts);
        Assert.False(string.IsNullOrEmpty(row.LastError));
    }

    [Fact]
    public async Task RecoveredSender_DeliversOnRetry()
    {
        var user = await AddUserAsync();
        await QueueAsync(user.Id);
        var sender = new FakeSender { Fail = true };
        var processor = Processor(sender);
        await processor.ProcessAsync();
        sender.Fail = false;
        _clock.UtcNow = _clock.UtcNow.AddMinutes(5);
        Assert.Equal(1, await processor.ProcessAsync());
        Assert.Equal(EmailOutboxStatus.Sent, (await _db.EmailOutbox.SingleAsync()).Status);
    }

    [Fact]
    public async Task UnconfirmedEmail_IsSkipped_AndNothingIsSent()
    {
        var user = await AddUserAsync(confirmed: false);
        await QueueAsync(user.Id);
        var sender = new FakeSender();
        await Processor(sender).ProcessAsync();
        Assert.Empty(sender.Sent);
        Assert.Equal(EmailOutboxStatus.Skipped, (await _db.EmailOutbox.SingleAsync()).Status);
    }

    [Fact]
    public async Task GateOff_SendsNothing()
    {
        var user = await AddUserAsync();
        await QueueAsync(user.Id);
        var sender = new FakeSender();
        Assert.Equal(0, await Processor(sender, Gate(new Flags())).ProcessAsync());
        Assert.Empty(sender.Sent);
    }

    // ---------- legacy hard-coded notifications ----------

    public static IEnumerable<object[]> LegacySamples() =>
    [
        ["Company Verification Approved", "Your company 'Nile Co' has been verified and approved on DealZone.", "notif.legacy.verificationApproved"],
        ["Company Verification Rejected", "Your company 'Nile Co' verification was rejected. Reason: blurry scan", "notif.legacy.verificationRejected"],
        ["Deal Confirmed", "Deal DZ-0001 has been mutually confirmed by both parties and is ready for fulfillment.", "notif.legacy.dealConfirmed"],
        ["Deal Confirmation Received", "The Buyer has confirmed Deal DZ-0001. Please review and confirm the deal.", "notif.legacy.dealConfirmationReceived"],
        ["Deal Cancelled", "Deal DZ-0001 was cancelled. Reason: changed plans", "notif.legacy.dealCancelled"],
        ["Dispute Opened", "A formal dispute was opened on Deal DZ-0001. Category: QualityDefect", "notif.legacy.disputeOpened"],
        ["Dispute Resolved", "Dispute on Deal DZ-0001 has been resolved by platform admins. Resolution: ResumeDeal.", "notif.legacy.disputeResolved"],
        ["New Offer Received", "Supplier 'Nile Textiles' submitted offer OFF-1 for RFQ RFQ-2026-000123.", "notif.legacy.offerReceived"],
        ["Offer Revision Received", "Supplier 'Nile Textiles' submitted revision 2 (OFF-1-R2) for RFQ RFQ-2026-000123.", "notif.legacy.offerRevision"],
        ["Offer Accepted", "Your offer OFF-1 for RFQ RFQ-1 has been accepted! Deal DZ-0002 has been created.", "notif.legacy.offerAccepted"],
        ["Offer Withdrawn", "Supplier 'Nile' has withdrawn offer OFF-1 for RFQ 'RFQ-1'.", "notif.legacy.offerWithdrawn"],
        ["Offer Expired", "Your offer OFF-1 for RFQ RFQ-1 has expired due to validity period end.", "notif.legacy.offerExpired"],
        ["Review Received", "Your company received a 5-star review for Deal DZ-0001.", "notif.legacy.reviewReceived"],
        ["RFQ Closed", "RFQ 'Cotton fabric' (RFQ-1) has been closed.", "notif.legacy.rfqClosed"],
        ["Shipment Created", "A shipment (SHP-1) has been created for Deal DZ-0001.", "notif.legacy.shipmentCreated"],
        ["Shipment Tracking Updated", "Tracking information updated for shipment SHP-1 on Deal DZ-0001.", "notif.legacy.shipmentTracking"],
        ["Shipment Status Updated", "Shipment SHP-1 for Deal DZ-0001 status updated to InTransit.", "notif.legacy.shipmentStatus"],
        ["Verification Application Submitted", "Verification documents for 'Nile Co' were submitted and are now under review.", "notif.legacy.verificationSubmitted"],
        ["عرض سعر جديد في انتظار ردك", "قدّمت شركة 'النيل' عرض سعر جديد بشأن منتجك 'قطن' بسعر 1,200 ج.م.", "notif.legacy.negoNew"],
        ["تم قبول عرض السعر — صفقة جديدة", "تم إنشاء صفقة جديدة DZ-0003 بقيمة 50,000 ج.م.", "notif.legacy.negoAccepted"],
    ];

    [Theory]
    [MemberData(nameof(LegacySamples))]
    public void LegacyText_MapsToATemplate_ThatRendersInBothLanguages(string title, string message, string expectedKey)
    {
        var mapped = LegacyNotificationMapper.TryMap(title, message);
        Assert.NotNull(mapped);
        Assert.Equal(expectedKey, mapped!.Key);
        foreach (var lang in new[] { "en", "ar" })
        {
            var rendered = BackendText.Get(mapped.Key + ".message", lang, mapped.Args);
            Assert.DoesNotContain("{", rendered); // every placeholder was filled
            Assert.NotEqual(mapped.Key + ".message", rendered);
        }
    }

    [Fact]
    public void LegacyEnumArguments_AreTranslated()
    {
        var mapped = LegacyNotificationMapper.TryMap("Shipment Status Updated", "Shipment SHP-1 for Deal DZ-0001 status updated to InTransit.")!;
        Assert.Contains("In transit", BackendText.Get(mapped.Key + ".message", "en", mapped.Args));
        Assert.Contains("في الطريق", BackendText.Get(mapped.Key + ".message", "ar", mapped.Args));
    }

    [Theory]
    [InlineData("Deal Confirmed", "something an admin typed by hand")]
    [InlineData("Unknown title", "Deal DZ-0001 has been marked Completed.")]
    [InlineData("", "x")]
    public void UnknownLegacyText_IsNotMapped(string title, string message) =>
        Assert.Null(LegacyNotificationMapper.TryMap(title, message));

    [Fact]
    public async Task LegacyCallSite_GetsATemplateAtWriteTime_AndKeepsItsOriginalText()
    {
        var user = await AddUserAsync();
        await Notifications().CreateNotificationAsync(user.Id, NotificationType.DealCompleted, "Deal Completed",
            "Deal DZ-0009 has been marked Completed.", "Deal", Guid.NewGuid(), "legacy1");
        var n = await _db.Notifications.SingleAsync();
        Assert.Equal("notif.legacy.dealCompleted", n.TemplateKey);
        Assert.Equal("Deal Completed", n.Title);
        Assert.Equal("Deal DZ-0009 has been marked Completed.", n.Message);
        Assert.Equal("اكتملت الصفقة", NotificationService.ToResponse(n, "ar").Title);
        Assert.Equal("Deal completed", NotificationService.ToResponse(n, "en").Title);
        Assert.Single(_db.EmailOutbox); // and it is e-mailed
    }

    [Fact]
    public async Task Backfill_MatchesKnownRows_KeepsUnknownOnes_AndIsIdempotent()
    {
        var user = await AddUserAsync();
        _db.Notifications.AddRange(
            Notification.Create(user.Id, NotificationType.DealCompleted, "Deal Completed", "Deal DZ-1 has been marked Completed."),
            Notification.Create(user.Id, NotificationType.OfferSubmitted, "New Offer Received", "Supplier 'A' submitted offer O-1 for RFQ R-1."),
            Notification.Create(user.Id, NotificationType.System, "Custom note", "An admin wrote this."));
        await _db.SaveChangesAsync();

        var first = await NotificationTemplateBackfill.RunAsync(_db);
        Assert.Equal(new NotificationBackfillResult(3, 2, 1), first);
        var custom = await _db.Notifications.SingleAsync(n => n.Title == "Custom note");
        Assert.Null(custom.TemplateKey);
        Assert.Equal("An admin wrote this.", custom.Message);

        var second = await NotificationTemplateBackfill.RunAsync(_db);
        Assert.Equal(1, second.Total); // only the unmatched row is looked at again
        Assert.Equal(0, second.Matched);
    }

    [Fact]
    public async Task Backfill_PagesThroughManyUnmatchedRows_WithoutRepeating()
    {
        // P2 S-09: keyset paging; every row is read exactly once per run, whatever the batch size.
        var user = await AddUserAsync();
        for (var i = 0; i < 7; i++)
            _db.Notifications.Add(Notification.Create(user.Id, NotificationType.System, "Custom " + i, "Free text " + i));
        await _db.SaveChangesAsync();
        var before = await _db.Notifications.CountAsync(n => n.TemplateKey == null);

        var r = await NotificationTemplateBackfill.RunAsync(_db, batchSize: 2);

        Assert.Equal(before, r.Total);
        Assert.Equal(0, r.Matched);
    }
}

internal static class NotificationTestExtensions
{
    public static Notification WithTemplate(this Notification n, LocalizedText template)
    {
        n.TemplateKey = template.Key;
        n.TemplateArgsJson = System.Text.Json.JsonSerializer.Serialize(template.Args);
        return n;
    }
}
