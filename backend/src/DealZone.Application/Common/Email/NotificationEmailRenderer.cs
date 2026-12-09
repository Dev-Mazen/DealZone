using System.Net;
using System.Text.RegularExpressions;
using DealZone.Application.Common.Localization;

namespace DealZone.Application.Common.Email;

public sealed record RenderedEmail(string Subject, string TextBody, string HtmlBody);

/// <summary>
/// Removes anything that looks like contact data (e-mail addresses, links, phone numbers) from text that goes into
/// an e-mail. Contact details unlock only after both parties confirm the PO, and only inside the site, so the
/// e-mail carries the site link and nothing else (users can type a phone number into a free-text reason).
/// </summary>
public static class EmailContentSanitizer
{
    public const string Mask = "•••";

    private static readonly TimeSpan Timeout = TimeSpan.FromMilliseconds(200);
    private static readonly Regex EmailAddress = new(@"[\w.+\-]+@[\w\-]+(\.[\w\-]+)+", RegexOptions.Compiled, Timeout);
    private static readonly Regex Link = new(@"(https?://|www\.|wa\.me/)\S+", RegexOptions.Compiled | RegexOptions.IgnoreCase, Timeout);
    // A run of digits (Latin or Arabic-Indic) with phone separators that is not glued to a word or a hyphen
    // (so "DZ-0001" and "RFQ-2026-000123" are kept) and has at least 9 digits.
    private static readonly Regex PhoneLike = new(@"(?<![\w\-])\+?[\d٠-٩][\d٠-٩\s\-().]{7,}[\d٠-٩]", RegexOptions.Compiled, Timeout);

    public static string Scrub(string? text)
    {
        if (string.IsNullOrEmpty(text)) return string.Empty;
        try
        {
            text = EmailAddress.Replace(text, Mask);
            text = Link.Replace(text, Mask);
            text = PhoneLike.Replace(text, m => m.Value.Count(c => char.IsDigit(c)) >= 9 ? Mask : m.Value);
            return text;
        }
        catch (RegexMatchTimeoutException)
        {
            return Mask;
        }
    }
}

/// <summary>Builds a notification e-mail from the same template key and arguments as the in-site notification.</summary>
public static class NotificationEmailRenderer
{
    public static string BuildUrl(string baseUrl, string linkPath)
    {
        var root = string.IsNullOrWhiteSpace(baseUrl) ? "http://localhost:5173" : baseUrl.TrimEnd('/');
        return root + (linkPath.StartsWith('/') ? linkPath : "/" + linkPath);
    }

    public static RenderedEmail Render(
        string? templateKey,
        IReadOnlyDictionary<string, string>? args,
        string? language,
        string url)
    {
        var lang = BackendText.Normalize(language);
        var hasTemplate = !string.IsNullOrEmpty(templateKey) && BackendText.Has(templateKey + ".title");
        var key = hasTemplate ? templateKey! : "email.generic";
        var title = EmailContentSanitizer.Scrub(BackendText.Get(key + ".title", lang, hasTemplate ? args : null));
        var message = EmailContentSanitizer.Scrub(BackendText.Get(key + ".message", lang, hasTemplate ? args : null));

        var greeting = BackendText.Get("email.layout.greeting", lang);
        var lead = BackendText.Get("email.layout.linkLead", lang);
        var button = BackendText.Get("email.layout.openButton", lang);
        var footer = BackendText.Get("email.layout.footer", lang);

        var subject = "DealZone: " + title;
        var text = $"{greeting}\n\n{title}\n{message}\n\n{lead}\n{url}\n\n--\n{footer}\n";

        var dir = lang == BackendText.Arabic ? "rtl" : "ltr";
        string E(string s) => WebUtility.HtmlEncode(s);
        var html = $"""
            <!DOCTYPE html>
            <html lang="{lang}" dir="{dir}">
            <head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
            <body style="margin:0;padding:0;background:#F4F7FB;font-family:Cairo,Inter,Arial,sans-serif;color:#06245B;">
              <div style="max-width:560px;margin:0 auto;padding:24px;">
                <div style="background:#06245B;color:#ffffff;padding:16px 24px;border-radius:12px 12px 0 0;font-weight:bold;">DealZone</div>
                <div style="background:#ffffff;padding:24px;border-radius:0 0 12px 12px;">
                  <p>{E(greeting)}</p>
                  <h2 style="margin:0 0 8px 0;font-size:18px;">{E(title)}</h2>
                  <p style="color:#334155;">{E(message)}</p>
                  <p><a href="{E(url)}" style="display:inline-block;background:#1266D6;color:#ffffff;text-decoration:none;padding:10px 20px;border-radius:8px;">{E(button)}</a></p>
                  <p style="color:#64748B;font-size:12px;">{E(footer)}</p>
                </div>
              </div>
            </body>
            </html>
            """;
        return new RenderedEmail(subject, text, html);
    }
}
