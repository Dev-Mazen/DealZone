namespace DealZone.Infrastructure.BackgroundJobs;

/// <summary>
/// Centralized configuration for platform background workers.
/// </summary>
public class BackgroundJobOptions
{
    public const string SectionName = "BackgroundJobs";

    /// <summary>
    /// Enable or disable automatic offer expiry worker.
    /// </summary>
    public bool EnableOfferExpiryJob { get; set; } = true;

    /// <summary>
    /// Interval in seconds between offer expiry runs. Default: 60s.
    /// </summary>
    public int OfferExpiryIntervalSeconds { get; set; } = 60;

    /// <summary>
    /// Maximum number of offers to evaluate and expire in a single batch.
    /// </summary>
    public int OfferExpiryBatchSize { get; set; } = 50;

    /// <summary>
    /// Enable or disable refresh token cleanup worker.
    /// </summary>
    public bool EnableTokenCleanupJob { get; set; } = true;

    /// <summary>
    /// Interval in hours between token cleanup runs. Default: 24 hours.
    /// </summary>
    public int TokenCleanupIntervalHours { get; set; } = 24;

    /// <summary>
    /// Retention in days for revoked or expired tokens before deletion. Default: 30 days.
    /// </summary>
    public int TokenRetentionDays { get; set; } = 30;

    /// <summary>Enable the worker that sends queued notification e-mails.</summary>
    public bool EnableEmailOutboxJob { get; set; } = true;

    /// <summary>Seconds between e-mail outbox runs.</summary>
    public int EmailOutboxIntervalSeconds { get; set; } = 15;

    /// <summary>Maximum e-mails sent per run.</summary>
    public int EmailOutboxBatchSize { get; set; } = 20;

    /// <summary>A failing e-mail is retried until this many attempts, then marked Failed.</summary>
    public int EmailOutboxMaxAttempts { get; set; } = 5;

    /// <summary>First retry delay in seconds; it doubles on every further attempt (capped at 6 hours).</summary>
    public int EmailOutboxBaseDelaySeconds { get; set; } = 60;

    /// <summary>Enable the worker that polls partner shipments and alerts the admin about overdue ETAs.</summary>
    public bool EnableShipmentJob { get; set; } = true;

    /// <summary>Seconds between shipment job runs.</summary>
    public int ShipmentJobIntervalSeconds { get; set; } = 300;

    /// <summary>Maximum shipments handled per run (polling and ETA alerts each).</summary>
    public int ShipmentJobBatchSize { get; set; } = 50;
}
