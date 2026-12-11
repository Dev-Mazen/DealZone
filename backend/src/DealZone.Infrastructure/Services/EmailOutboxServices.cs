using System.Text.Json;
using DealZone.Application.Common.Email;
using DealZone.Application.Common.Features;
using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Notifications;
using DealZone.Infrastructure.BackgroundJobs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// E-mail delivery is active only when <c>Features:EmailNotifications</c> is ON and there is somewhere to
/// deliver (an SMTP host, or the development file sink). With no SMTP configuration it is OFF.
/// </summary>
public sealed class EmailDeliveryGate
{
    private readonly IFeatureFlags _flags;
    private readonly bool _hasTransport;

    public EmailDeliveryGate(IFeatureFlags flags, bool hasTransport)
    {
        _flags = flags;
        _hasTransport = hasTransport;
    }

    public bool IsActive => _hasTransport && _flags.IsEnabled(FeatureFlagNames.EmailNotifications);
}

/// <summary>Which notification types are also e-mailed. A mapping, not a limit: add a type here to e-mail it.</summary>
public static class EmailEventPolicy
{
    private static readonly HashSet<NotificationType> Emailed =
    [
        NotificationType.RfqReceived,                    // new RFQ routed to a supplier
        NotificationType.RfqPublished,
        NotificationType.OfferSubmitted,                 // new quote received
        NotificationType.OfferRevisionSubmitted,
        NotificationType.OfferAccepted,
        NotificationType.OfferRejected,
        NotificationType.DealCreated,
        NotificationType.DealConfirmationReceived,       // PO ready to confirm
        NotificationType.DealConfirmed,
        NotificationType.DealCompleted,
        NotificationType.DealCancellationRequested,
        NotificationType.DealCancelled,
        NotificationType.DealStatusChanged,              // deal status changed
        NotificationType.PaymentReceiptUploaded,         // receipt uploaded
        NotificationType.PaymentReceiptNotReceived,      // supplier rejected a receipt
        NotificationType.DealDisputeOpened,
        NotificationType.DealDisputeResolved,
        NotificationType.ShipmentCreated,                // shipment updates (hook used by session 3)
        NotificationType.ShipmentTrackingUpdated,
        NotificationType.ShipmentStatusChanged,
        NotificationType.SectorOpened,                   // a sector the company waited for is open (consenting companies only)
    ];

    public static bool ShouldEmail(NotificationType type) => Emailed.Contains(type);
}

public sealed class EmailOutboxEnqueuer : IEmailOutboxEnqueuer
{
    private readonly DealZoneDbContext _context;
    private readonly EmailDeliveryGate _gate;
    private readonly IDateTimeProvider _clock;
    private readonly ILogger<EmailOutboxEnqueuer> _logger;

    public EmailOutboxEnqueuer(DealZoneDbContext context, EmailDeliveryGate gate, IDateTimeProvider clock, ILogger<EmailOutboxEnqueuer> logger)
    {
        _context = context;
        _gate = gate;
        _clock = clock;
        _logger = logger;
    }

    public async Task EnqueueAsync(IReadOnlyCollection<Notification> notifications, CancellationToken cancellationToken = default)
    {
        List<EmailOutbox>? added = null;
        try
        {
            if (!_gate.IsActive) return;
            var wanted = notifications.Where(n => EmailEventPolicy.ShouldEmail(n.Type)).ToList();
            if (wanted.Count == 0) return;

            var keys = wanted.ToDictionary(n => n.Id, EventKey);
            var keyList = keys.Values.ToList();
            var existing = (await _context.EmailOutbox.AsNoTracking()
                .Where(e => keyList.Contains(e.EventKey))
                .Select(e => e.EventKey)
                .ToListAsync(cancellationToken)).ToHashSet();

            var now = _clock.UtcNow;
            added = [];
            foreach (var n in wanted)
            {
                var key = keys[n.Id];
                if (!existing.Add(key)) continue;
                added.Add(new EmailOutbox
                {
                    UserId = n.UserId,
                    EventKey = key,
                    Type = n.Type,
                    TemplateKey = n.TemplateKey,
                    TemplateArgsJson = n.TemplateArgsJson,
                    LinkPath = await LinkPathAsync(n, cancellationToken),
                    Status = EmailOutboxStatus.Pending,
                    NextAttemptAtUtc = now,
                    CreatedAtUtc = now,
                });
            }
            if (added.Count == 0) return;
            _context.EmailOutbox.AddRange(added);
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            // An e-mail problem must never break the operation that raised the notification.
            _logger.LogWarning(ex, "Could not queue notification e-mails; the in-site notifications were still created.");
            if (added is not null)
                foreach (var row in added) _context.Entry(row).State = EntityState.Detached;
        }
    }

    internal static string EventKey(Notification n) =>
        string.IsNullOrWhiteSpace(n.IdempotencyKey) ? $"n:{n.Id}" : $"{n.UserId}:{n.IdempotencyKey}";

    private async Task<string> LinkPathAsync(Notification n, CancellationToken ct)
    {
        var id = n.RelatedEntityId;
        switch (n.RelatedEntityType)
        {
            case "Deal" when id.HasValue: return $"/deals/{id}";
            case "Rfq" when id.HasValue: return $"/rfqs/{id}";
            case "Shipment" when id.HasValue: return $"/shipments/{id}";
            case "Negotiation" when id.HasValue: return $"/negotiations/{id}";
            case "Offer" when id.HasValue:
                var rfqId = await _context.Offers.AsNoTracking().Where(o => o.Id == id).Select(o => (Guid?)o.RfqId).FirstOrDefaultAsync(ct);
                return rfqId.HasValue ? $"/rfqs/{rfqId}" : "/notifications";
            case "Sector": return "/dashboard";
            case "SectorVerification": return "/onboarding/verification";
            default: return "/notifications";
        }
    }
}

public interface IEmailOutboxProcessor
{
    /// <summary>Sends due e-mails. Returns how many were sent.</summary>
    Task<int> ProcessAsync(CancellationToken cancellationToken = default);
}

public sealed class EmailOutboxProcessor : IEmailOutboxProcessor
{
    private readonly DealZoneDbContext _context;
    private readonly IEmailSender _sender;
    private readonly EmailDeliveryGate _gate;
    private readonly IDateTimeProvider _clock;
    private readonly BackgroundJobOptions _jobs;
    private readonly SmtpSettings _smtp;
    private readonly ILogger<EmailOutboxProcessor> _logger;

    public EmailOutboxProcessor(
        DealZoneDbContext context, IEmailSender sender, EmailDeliveryGate gate, IDateTimeProvider clock,
        IOptions<BackgroundJobOptions> jobs, IOptions<SmtpSettings> smtp, ILogger<EmailOutboxProcessor> logger)
    {
        _context = context;
        _sender = sender;
        _gate = gate;
        _clock = clock;
        _jobs = jobs.Value;
        _smtp = smtp.Value;
        _logger = logger;
    }

    public async Task<int> ProcessAsync(CancellationToken cancellationToken = default)
    {
        if (!_gate.IsActive) return 0;

        var now = _clock.UtcNow;
        var batch = Math.Clamp(_jobs.EmailOutboxBatchSize, 1, 500);
        var due = await _context.EmailOutbox
            .Where(e => e.Status == EmailOutboxStatus.Pending && e.NextAttemptAtUtc <= now)
            .OrderBy(e => e.NextAttemptAtUtc)
            .Take(batch)
            .ToListAsync(cancellationToken);
        if (due.Count == 0) return 0;

        var userIds = due.Select(e => e.UserId).Distinct().ToList();
        var users = await _context.Users.AsNoTracking()
            .Where(u => userIds.Contains(u.Id))
            .Select(u => new { u.Id, u.Email, u.IsEmailConfirmed, u.PreferredLanguage })
            .ToDictionaryAsync(u => u.Id, cancellationToken);

        var sent = 0;
        foreach (var row in due)
        {
            if (!users.TryGetValue(row.UserId, out var user) || !user.IsEmailConfirmed || string.IsNullOrWhiteSpace(user.Email))
            {
                row.Status = EmailOutboxStatus.Skipped;
                await _context.SaveChangesAsync(cancellationToken);
                continue;
            }

            try
            {
                var args = string.IsNullOrEmpty(row.TemplateArgsJson)
                    ? null
                    : JsonSerializer.Deserialize<Dictionary<string, string>>(row.TemplateArgsJson);
                var url = NotificationEmailRenderer.BuildUrl(_smtp.FrontendBaseUrl, row.LinkPath);
                var mail = NotificationEmailRenderer.Render(row.TemplateKey, args, user.PreferredLanguage, url);
                await _sender.SendAsync(new OutgoingEmail(user.Email, mail.Subject, mail.TextBody, mail.HtmlBody), cancellationToken);
                row.Status = EmailOutboxStatus.Sent;
                row.SentAtUtc = _clock.UtcNow;
                row.LastError = null;
                sent++;
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                row.Attempts++;
                var error = $"{ex.GetType().Name}: {ex.Message}";
                row.LastError = error.Length > 500 ? error[..500] : error;
                if (row.Attempts >= Math.Max(1, _jobs.EmailOutboxMaxAttempts))
                {
                    row.Status = EmailOutboxStatus.Failed;
                    _logger.LogError(ex, "E-mail {EventKey} gave up after {Attempts} attempts.", row.EventKey, row.Attempts);
                }
                else
                {
                    row.NextAttemptAtUtc = _clock.UtcNow + Backoff(row.Attempts);
                    _logger.LogWarning(ex, "E-mail {EventKey} failed (attempt {Attempts}); retry at {Next}.", row.EventKey, row.Attempts, row.NextAttemptAtUtc);
                }
            }
            await _context.SaveChangesAsync(cancellationToken);
        }
        return sent;
    }

    /// <summary>Growing delay: base x 2^(attempt-1), capped at 6 hours.</summary>
    internal TimeSpan Backoff(int attempt)
    {
        var seconds = Math.Max(1, _jobs.EmailOutboxBaseDelaySeconds) * Math.Pow(2, Math.Max(0, attempt - 1));
        return TimeSpan.FromSeconds(Math.Min(seconds, TimeSpan.FromHours(6).TotalSeconds));
    }
}
