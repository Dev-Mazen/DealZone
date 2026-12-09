namespace DealZone.Api.Options;

public class RateLimitingOptions
{
    public const string SectionName = "RateLimiting";

    public bool Enabled { get; set; } = true;
    public int LoginPermitLimit { get; set; } = 5;
    public int RegisterPermitLimit { get; set; } = 3;
    public int PasswordResetPermitLimit { get; set; } = 3;
    public int ResendConfirmationPermitLimit { get; set; } = 3;
    /// <summary>P2 P-07: shipping-partner webhook calls per client IP per window. Partners batch events, so this is higher than the auth limits.</summary>
    public int WebhookPermitLimit { get; set; } = 120;
    public int WindowSeconds { get; set; } = 60;
}

public static class RateLimitPolicies
{
    public const string AuthLogin = "auth-login";
    public const string AuthRegister = "auth-register";
    public const string AuthPassword = "auth-password";
    public const string AuthResendConfirmation = "auth-resend-confirmation";
    public const string ShippingWebhook = "shipping-webhook";

    /// <summary>
    /// P2 P-07: the webhook is anonymous by design (the provider's signature is the guard), so it gets its own limit per client IP.
    /// The client IP is only correct behind a proxy once forwarded headers are trusted (see docs/SECURITY_TODO.md, S-03).
    /// </summary>
    public static System.Threading.RateLimiting.RateLimitPartition<string> Webhook(RateLimitingOptions opt, string clientIp)
    {
        if (!opt.Enabled) return System.Threading.RateLimiting.RateLimitPartition.GetNoLimiter("none");
        return System.Threading.RateLimiting.RateLimitPartition.GetFixedWindowLimiter("webhook:" + clientIp, _ => new System.Threading.RateLimiting.FixedWindowRateLimiterOptions
        {
            PermitLimit = Math.Max(1, opt.WebhookPermitLimit),
            Window = TimeSpan.FromSeconds(Math.Max(10, opt.WindowSeconds)),
            QueueLimit = 0
        });
    }
}
