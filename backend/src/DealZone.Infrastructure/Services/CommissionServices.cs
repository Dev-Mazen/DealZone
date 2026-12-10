using System.Text.Json;
using DealZone.Application.Admin.DTOs;
using DealZone.Application.Common.Features;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Services;

/// <summary>Effective commission values: the admin table is the source of truth, configuration is only a fallback.</summary>
public class CommissionSettingsProvider : ICommissionSettingsProvider
{
    private readonly DealZoneDbContext _db;
    private readonly CommissionSettings _config;
    private readonly PricingSettings _pricing;

    public CommissionSettingsProvider(DealZoneDbContext db, IOptions<CommissionSettings> config, IOptions<PricingSettings>? pricing = null)
    {
        _db = db;
        _config = config.Value;
        _pricing = pricing?.Value ?? new PricingSettings();
    }

    public async Task<CommissionValues> GetEffectiveAsync(CancellationToken cancellationToken = default)
    {
        var defaultVat = _pricing.VatRate * 100m;
        var row = await _db.CommissionSettings.AsNoTracking().FirstOrDefaultAsync(cancellationToken);
        if (row is not null)
            return new CommissionValues(row.RatePercent, row.MinAmount, row.MaxAmount, row.FreeDeals, CommissionSource.Table,
                row.CommissionEnabled, row.VatRegistered, row.VatRatePercent ?? _config.VatRatePercent ?? defaultVat);

        var any = _config.RatePercent.HasValue || _config.MinAmount.HasValue || _config.MaxAmount.HasValue || _config.FreeDeals.HasValue;
        return new CommissionValues(_config.RatePercent, _config.MinAmount, _config.MaxAmount, _config.FreeDeals,
            any ? CommissionSource.Config : CommissionSource.None,
            null, _config.VatRegistered, _config.VatRatePercent ?? defaultVat);
    }
}

public class CommissionAdminService : ICommissionAdminService
{
    private readonly DealZoneDbContext _db;
    private readonly ICommissionSettingsProvider _provider;
    private readonly IFeatureFlags _features;
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _clock;
    private readonly ILogger<CommissionAdminService> _logger;

    public CommissionAdminService(DealZoneDbContext db, ICommissionSettingsProvider provider, IFeatureFlags features,
        ICurrentUser currentUser, IDateTimeProvider clock, ILogger<CommissionAdminService> logger)
    {
        _db = db;
        _provider = provider;
        _features = features;
        _currentUser = currentUser;
        _clock = clock;
        _logger = logger;
    }

    public async Task<CommissionSettingsResponse> GetAsync(CancellationToken cancellationToken = default)
    {
        var v = await _provider.GetEffectiveAsync(cancellationToken);
        var updated = await _db.CommissionSettings.AsNoTracking().Select(x => x.UpdatedAtUtc).FirstOrDefaultAsync(cancellationToken);
        return new CommissionSettingsResponse(v.RatePercent, v.MinAmount, v.MaxAmount, v.FreeDeals, v.Source,
            v.IsEnabled(_features.IsEnabled(FeatureFlagNames.Commission)), updated,
            v.EnabledOverride, v.VatRegistered, v.VatRatePercent);
    }

    public async Task<CommissionSettingsResponse> UpdateAsync(UpdateCommissionSettingsRequest r, CancellationToken cancellationToken = default)
    {
        Validate(r);
        var before = await _provider.GetEffectiveAsync(cancellationToken);
        var row = await _db.CommissionSettings.FirstOrDefaultAsync(cancellationToken);
        var now = _clock.UtcNow;
        if (row is null)
        {
            row = new CommissionSetting();
            _db.CommissionSettings.Add(row);
        }
        row.RatePercent = r.RatePercent;
        row.MinAmount = r.MinAmount;
        row.MaxAmount = r.MaxAmount;
        row.FreeDeals = r.FreeDeals;
        row.CommissionEnabled = r.CommissionEnabled;
        row.VatRegistered = r.VatRegistered;
        row.VatRatePercent = r.VatRatePercent;
        row.UpdatedAtUtc = now;
        row.UpdatedByUserId = _currentUser.Id;

        _db.CommissionSettingAudits.Add(new CommissionSettingAudit
        {
            ChangedByUserId = _currentUser.Id,
            ChangedAtUtc = now,
            BeforeJson = Serialize(before.RatePercent, before.MinAmount, before.MaxAmount, before.FreeDeals,
                before.EnabledOverride, before.VatRegistered, before.VatRatePercent),
            AfterJson = Serialize(r.RatePercent, r.MinAmount, r.MaxAmount, r.FreeDeals,
                r.CommissionEnabled, r.VatRegistered, r.VatRatePercent ?? before.VatRatePercent),
        });
        await _db.SaveChangesAsync(cancellationToken);
        _logger.LogInformation("Commission settings changed by admin {AdminId}", _currentUser.Id);
        return await GetAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<CommissionAuditRow>> ListAuditAsync(int take, CancellationToken cancellationToken = default)
        => await _db.CommissionSettingAudits.AsNoTracking()
            .OrderByDescending(a => a.ChangedAtUtc)
            .Take(Math.Clamp(take, 1, 200))
            .Select(a => new CommissionAuditRow(a.Id, a.ChangedByUserId, a.ChangedAtUtc, a.BeforeJson, a.AfterJson))
            .ToListAsync(cancellationToken);

    private static string Serialize(decimal? rate, decimal? min, decimal? max, int? free, bool? enabled, bool vatRegistered, decimal? vatRate) =>
        JsonSerializer.Serialize(new
        {
            ratePercent = rate, minAmount = min, maxAmount = max, freeDeals = free,
            commissionEnabled = enabled, vatRegistered, vatRatePercent = vatRate,
        });

    private static void Validate(UpdateCommissionSettingsRequest r)
    {
        if (r.RatePercent is { } rate && (rate < 0 || rate > 100 || decimal.Round(rate, 2) != rate))
            throw new ValidationException(nameof(r.RatePercent), "The rate must be between 0 and 100 (2 decimals at most).", ErrorCodes.CommissionRateInvalid);
        if (r.MinAmount is < 0)
            throw new ValidationException(nameof(r.MinAmount), "The minimum cannot be negative.", ErrorCodes.CommissionAmountInvalid);
        if (r.MaxAmount is < 0)
            throw new ValidationException(nameof(r.MaxAmount), "The maximum cannot be negative.", ErrorCodes.CommissionAmountInvalid);
        if (r.MinAmount.HasValue && r.MaxAmount.HasValue && r.MinAmount > r.MaxAmount)
            throw new ValidationException(nameof(r.MinAmount), "The minimum must not exceed the maximum.", ErrorCodes.CommissionMinGreaterThanMax);
        if (r.FreeDeals is < 0)
            throw new ValidationException(nameof(r.FreeDeals), "Free deals cannot be negative.", ErrorCodes.CommissionFreeDealsInvalid);
        if (r.VatRatePercent is { } vat && (vat < 0 || vat > 100 || decimal.Round(vat, 2) != vat))
            throw new ValidationException(nameof(r.VatRatePercent), "The VAT rate must be between 0 and 100 (2 decimals at most).", ErrorCodes.CommissionRateInvalid);
    }
}

public class CommissionRecorder : ICommissionRecorder
{
    private readonly DealZoneDbContext _db;
    private readonly ICommissionSettingsProvider _provider;
    private readonly IFeatureFlags _features;
    private readonly IDateTimeProvider _clock;

    public CommissionRecorder(DealZoneDbContext db, ICommissionSettingsProvider provider, IFeatureFlags features, IDateTimeProvider clock)
    {
        _db = db;
        _provider = provider;
        _features = features;
        _clock = clock;
    }

    public async Task EnsureRecordAsync(Deal deal, CancellationToken cancellationToken = default)
    {
        if (await _db.CommissionRecords.AnyAsync(r => r.DealId == deal.Id, cancellationToken)) return;
        if (_db.ChangeTracker.Entries<CommissionRecord>().Any(e => e.State == EntityState.Added && e.Entity.DealId == deal.Id)) return;

        var v = await _provider.GetEffectiveAsync(cancellationToken);
        var enabled = v.IsEnabled(_features.IsEnabled(FeatureFlagNames.Commission));
        var record = new CommissionRecord
        {
            DealId = deal.Id,
            SupplierCompanyId = deal.SupplierCompanyId,
            DealValue = deal.AgreedPrice,
            Currency = deal.Currency,
            CommissionEnabled = enabled,
            RecordedAtUtc = _clock.UtcNow,
        };

        if (enabled)
        {
            record.RatePercent = v.RatePercent;
            record.MinAmount = v.MinAmount;
            record.MaxAmount = v.MaxAmount;

            // Free deals are per supplier, counted only among records made while the commission was ON.
            var used = await _db.CommissionRecords.CountAsync(r => r.SupplierCompanyId == deal.SupplierCompanyId && r.CommissionEnabled, cancellationToken);
            if (v.FreeDeals is { } free && used < free)
            {
                record.IsFreeDeal = true;
                record.CommissionAmount = 0m;
            }
            else
            {
                record.CommissionAmount = CommissionCalculator.Compute(deal.AgreedPrice, v.RatePercent, v.MinAmount, v.MaxAmount);
            }
        }

        _db.CommissionRecords.Add(record);
    }
}
