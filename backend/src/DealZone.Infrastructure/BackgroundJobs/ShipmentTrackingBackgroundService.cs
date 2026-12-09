using DealZone.Application.Common.Interfaces;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.BackgroundJobs;

/// <summary>
/// Periodic shipment work: the polling fallback for partner webhooks that never arrived, and the admin
/// alert for shipments whose ETA passed with no update. With no partner enabled, polling does nothing.
/// </summary>
public class ShipmentTrackingBackgroundService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly IOptions<BackgroundJobOptions> _options;
    private readonly ILogger<ShipmentTrackingBackgroundService> _logger;

    public ShipmentTrackingBackgroundService(
        IServiceScopeFactory scopeFactory,
        IOptions<BackgroundJobOptions> options,
        ILogger<ShipmentTrackingBackgroundService> logger)
    {
        _scopeFactory = scopeFactory;
        _options = options;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_options.Value.EnableShipmentJob)
        {
            _logger.LogInformation("Shipment tracking background job is disabled by configuration.");
            return;
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var service = scope.ServiceProvider.GetRequiredService<IShipmentTrackingService>();
                var batch = Math.Max(1, _options.Value.ShipmentJobBatchSize);
                var polled = await service.PollPartnerShipmentsAsync(batch, stoppingToken);
                var alerted = await service.AlertOverdueEtasAsync(batch, stoppingToken);
                if (polled > 0 || alerted > 0)
                    _logger.LogInformation("Shipment job: {Polled} partner update(s), {Alerted} overdue alert(s).", polled, alerted);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Unexpected error in the shipment tracking background run.");
            }

            try
            {
                await Task.Delay(TimeSpan.FromSeconds(Math.Max(30, _options.Value.ShipmentJobIntervalSeconds)), stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
        }
    }
}
