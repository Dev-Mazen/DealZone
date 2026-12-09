using DealZone.Domain.Notifications;

namespace DealZone.Application.Common.Interfaces;

/// <summary>A fully rendered e-mail ready to hand to a transport.</summary>
public sealed record OutgoingEmail(string To, string Subject, string TextBody, string HtmlBody);

/// <summary>Transport for notification e-mails (SMTP in production, a file in development).</summary>
public interface IEmailSender
{
    Task SendAsync(OutgoingEmail email, CancellationToken cancellationToken = default);
}

/// <summary>Queues an e-mail for each in-site notification that should also be e-mailed. Never throws.</summary>
public interface IEmailOutboxEnqueuer
{
    Task EnqueueAsync(IReadOnlyCollection<Notification> notifications, CancellationToken cancellationToken = default);
}
