using DealZone.Application.Common.Localization;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace DealZone.Infrastructure.Services;

public sealed record NotificationBackfillResult(int Total, int Matched, int Unmatched);

/// <summary>
/// One-off, idempotent script: gives old text-only notifications a template key + arguments when their text matches
/// a known hard-coded message. The original Title/Message are never changed, so unmatched rows (and any row, if the
/// template columns are cleared) show exactly what they showed before.
/// </summary>
public static class NotificationTemplateBackfill
{
    public static async Task<NotificationBackfillResult> RunAsync(DealZoneDbContext context, CancellationToken ct = default, int batchSize = 500)
    {
        int total = 0, matched = 0;
        var skipIds = new HashSet<Guid>(); // unmatched rows already looked at in this run
        while (true)
        {
            var rows = await context.Notifications
                .Where(n => n.TemplateKey == null && !skipIds.Contains(n.Id))
                .OrderBy(n => n.Id)
                .Take(batchSize)
                .ToListAsync(ct);
            if (rows.Count == 0) break;

            foreach (var n in rows)
            {
                total++;
                var template = LegacyNotificationMapper.TryMap(n.Title, n.Message);
                if (template is null) { skipIds.Add(n.Id); continue; }
                n.TemplateKey = template.Key;
                n.TemplateArgsJson = template.Args is null ? null : System.Text.Json.JsonSerializer.Serialize(template.Args);
                matched++;
            }
            await context.SaveChangesAsync(ct);
            // Matched rows now have a key and drop out of the query; only unmatched ones can repeat, hence skipIds.
        }
        return new NotificationBackfillResult(total, matched, total - matched);
    }
}

/// <summary>Runs the backfill once at start-up (switch off with <c>Notifications:BackfillTemplates=false</c>). Never blocks start-up.</summary>
public sealed class NotificationTemplateBackfillHostedService : BackgroundService
{
    private readonly IServiceScopeFactory _scopes;
    private readonly IConfiguration _configuration;
    private readonly ILogger<NotificationTemplateBackfillHostedService> _logger;

    public NotificationTemplateBackfillHostedService(IServiceScopeFactory scopes, IConfiguration configuration, ILogger<NotificationTemplateBackfillHostedService> logger)
    {
        _scopes = scopes;
        _configuration = configuration;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!bool.TryParse(_configuration["Notifications:BackfillTemplates"], out var on) || !on) return;
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken); // let migrations finish first
            using var scope = _scopes.CreateScope();
            var context = scope.ServiceProvider.GetRequiredService<DealZoneDbContext>();
            var r = await NotificationTemplateBackfill.RunAsync(context, stoppingToken);
            _logger.LogInformation("Notification template backfill: {Matched} matched, {Unmatched} unmatched (kept original text), {Total} checked.", r.Matched, r.Unmatched, r.Total);
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Notification template backfill failed; notifications keep their original text.");
        }
    }
}
