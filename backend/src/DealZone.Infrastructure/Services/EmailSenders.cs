using System.Net;
using System.Net.Mail;
using System.Text.RegularExpressions;
using DealZone.Application.Common.Interfaces;
using DealZone.Infrastructure.Options;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Services;

/// <summary>SMTP transport. Host, port, user and from-address come from configuration; the password from user-secrets/env.</summary>
public sealed class SmtpEmailSender : IEmailSender
{
    private readonly SmtpSettings _settings;

    public SmtpEmailSender(IOptions<SmtpSettings> settings) => _settings = settings.Value;

    public async Task SendAsync(OutgoingEmail email, CancellationToken cancellationToken = default)
    {
        using var message = new MailMessage
        {
            From = new MailAddress(_settings.FromEmail, _settings.FromName),
            Subject = email.Subject,
            Body = email.TextBody,
            IsBodyHtml = false,
        };
        message.To.Add(email.To);
        message.AlternateViews.Add(AlternateView.CreateAlternateViewFromString(email.HtmlBody, null, "text/html"));

        using var client = new SmtpClient(_settings.Host, _settings.Port)
        {
            EnableSsl = _settings.EnableSsl,
            Timeout = Math.Max(1, _settings.TimeoutSeconds) * 1000,
        };
        if (!string.IsNullOrWhiteSpace(_settings.Username))
            client.Credentials = new NetworkCredential(_settings.Username, _settings.Password);
        await client.SendMailAsync(message, cancellationToken);
    }
}

/// <summary>Development transport: writes each e-mail to a folder (and the log) instead of sending it.</summary>
public sealed class FileEmailSender : IEmailSender
{
    private readonly string _directory;
    private readonly ILogger<FileEmailSender> _logger;

    public FileEmailSender(string directory, ILogger<FileEmailSender> logger)
    {
        _directory = directory;
        _logger = logger;
    }

    public async Task SendAsync(OutgoingEmail email, CancellationToken cancellationToken = default)
    {
        Directory.CreateDirectory(_directory);
        var safeTo = Regex.Replace(email.To, @"[^\w.@\-]", "_");
        var stem = $"{DateTimeOffset.UtcNow:yyyyMMdd-HHmmss-fff}_{safeTo}";
        if (stem.Length > 100) stem = stem[..100];
        stem += "_" + Guid.NewGuid().ToString("N")[..8];
        var header = $"To: {email.To}\nSubject: {email.Subject}\n\n";
        await File.WriteAllTextAsync(Path.Combine(_directory, stem + ".txt"), header + email.TextBody, cancellationToken);
        await File.WriteAllTextAsync(Path.Combine(_directory, stem + ".html"), email.HtmlBody, cancellationToken);
        _logger.LogInformation("[DEV EMAIL FILE] {Subject} -> {Directory}", email.Subject, _directory);
    }
}
