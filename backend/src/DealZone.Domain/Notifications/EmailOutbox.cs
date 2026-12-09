using DealZone.Domain.Common;

namespace DealZone.Domain.Notifications;

public enum EmailOutboxStatus
{
    Pending = 0,
    Sent = 1,
    /// <summary>Gave up after the maximum number of attempts.</summary>
    Failed = 2,
    /// <summary>Nothing to send (user has no confirmed email, or e-mail is switched off).</summary>
    Skipped = 3,
}

/// <summary>
/// One e-mail waiting to be sent for an in-site notification. The row stores only a template key and its
/// arguments (never an address or contact details): the e-mail is rendered when it is sent, in the user's language.
/// </summary>
public class EmailOutbox : BaseEntity
{
    public Guid UserId { get; set; }

    /// <summary>Unique: the same event is never e-mailed twice to the same user.</summary>
    public string EventKey { get; set; } = string.Empty;

    public NotificationType Type { get; set; }

    /// <summary>i18n key ("notif.x"); null means the notification had no template, so a generic text is sent.</summary>
    public string? TemplateKey { get; set; }
    public string? TemplateArgsJson { get; set; }

    /// <summary>Site-relative page the e-mail links to (for example "/deals/{id}").</summary>
    public string LinkPath { get; set; } = "/notifications";

    public EmailOutboxStatus Status { get; set; } = EmailOutboxStatus.Pending;
    public int Attempts { get; set; }
    public DateTimeOffset NextAttemptAtUtc { get; set; }
    public string? LastError { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset? SentAtUtc { get; set; }
}
