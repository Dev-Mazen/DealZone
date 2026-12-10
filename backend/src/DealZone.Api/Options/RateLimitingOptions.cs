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
    /// <summary>P2 S-02: every request of one signed-in user (or one IP for visitors) per window. A broad net, far above normal use.</summary>
    public int GlobalPermitLimit { get; set; } = 600;
    /// <summary>P2 S-02: file uploads per user per window (verification documents, receipts, evidence, photos, avatar).</summary>
    public int UploadPermitLimit { get; set; } = 20;
    /// <summary>P2 S-02: creating RFQs, quotes, direct orders and negotiations per user per window.</summary>
    public int WritePermitLimit { get; set; } = 30;
    /// <summary>P2 S-02: public directory and catalog reads per IP per window (scraping guard).</summary>
    public int PublicReadPermitLimit { get; set; } = 120;
    public int WindowSeconds { get; set; } = 60;
}

public static class RateLimitPolicies
{
    public const string AuthLogin = "auth-login";
    public const string AuthRegister = "auth-register";
    public const string AuthPassword = "auth-password";
    public const string AuthResendConfirmation = "auth-resend-confirmation";
    public const string ShippingWebhook = "shipping-webhook";
    /// <summary>P2 S-02: uploads, per user.</summary>
    public const string Upload = "upload";
    /// <summary>P2 S-02: creating RFQs, quotes, orders and negotiations, per user.</summary>
    public const string Write = "write";
    /// <summary>P2 S-02: anonymous directory/catalog reads, per IP.</summary>
    public const string PublicRead = "public-read";

    /// <summary>The signed-in user's id, else the client IP (visitors). Needs authentication to run before the limiter.</summary>
    public static string UserOrIp(Microsoft.AspNetCore.Http.HttpContext context)
    {
        var user = context.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value ?? context.User.FindFirst("sub")?.Value;
        return string.IsNullOrEmpty(user) ? "ip:" + (context.Connection.RemoteIpAddress?.ToString() ?? "unknown") : "user:" + user;
    }

    /// <summary>A sliding-window partition for <paramref name="key"/>; no limit when rate limiting is switched off.</summary>
    public static System.Threading.RateLimiting.RateLimitPartition<string> Partition(RateLimitingOptions opt, string policy, string key, int permitLimit)
    {
        if (!opt.Enabled) return System.Threading.RateLimiting.RateLimitPartition.GetNoLimiter("none");
        return System.Threading.RateLimiting.RateLimitPartition.GetSlidingWindowLimiter(policy + ":" + key, _ => new System.Threading.RateLimiting.SlidingWindowRateLimiterOptions
        {
            PermitLimit = Math.Max(1, permitLimit),
            Window = TimeSpan.FromSeconds(Math.Max(10, opt.WindowSeconds)),
            SegmentsPerWindow = 2,
            QueueLimit = 0
        });
    }

    /// <summary>The global net. Health checks and the partner webhook (which has its own limit) are not counted.</summary>
    public static System.Threading.RateLimiting.RateLimitPartition<string> Global(RateLimitingOptions opt, Microsoft.AspNetCore.Http.HttpContext context)
    {
        var path = context.Request.Path;
        if (path.StartsWithSegments("/health") || path.StartsWithSegments("/api/shipping/webhooks"))
            return System.Threading.RateLimiting.RateLimitPartition.GetNoLimiter("none");
        return Partition(opt, "global", UserOrIp(context), opt.GlobalPermitLimit);
    }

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
