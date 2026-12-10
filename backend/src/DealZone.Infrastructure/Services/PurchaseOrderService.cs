using System.Text.Json;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Features;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Privacy;
using DealZone.Application.Common.Validation;
using DealZone.Application.Deals.DTOs;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Infrastructure.Documents;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// Numbered purchase orders. Numbers come from a <see cref="DocumentCounter"/> row updated with an optimistic
/// concurrency check in the same save (one transaction) as the new PO; the PO number and sequence are unique
/// indexes as a second guard. A PO's terms are a snapshot and never change: a change means cancel + reissue.
/// </summary>
public class PurchaseOrderService : IPurchaseOrderService
{
    public const string CounterName = "PurchaseOrder";
    public const string FontMissingCode = "pdf.fontMissing";
    public const string NotAvailableCode = "po.notAvailable";
    private const int MaxAllocationAttempts = 8;

    private readonly DealZoneDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _dateTimeProvider;
    private readonly IFeatureFlags _features;
    private readonly PurchaseOrderSettings _settings;
    private readonly PaymentSettings _payments;
    private readonly DealZone.Application.Admin.DTOs.ICommissionSettingsProvider _commission;
    private readonly ILogger<PurchaseOrderService> _logger;

    public PurchaseOrderService(
        DealZoneDbContext context,
        ICurrentUser currentUser,
        IDateTimeProvider dateTimeProvider,
        IFeatureFlags features,
        IOptions<PurchaseOrderSettings> settings,
        IOptions<PaymentSettings> payments,
        DealZone.Application.Admin.DTOs.ICommissionSettingsProvider commission,
        ILogger<PurchaseOrderService> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _dateTimeProvider = dateTimeProvider;
        _features = features;
        _settings = settings.Value;
        _payments = payments.Value;
        _commission = commission;
        _logger = logger;
    }

    public string FormatNumber(long sequence) =>
        _settings.NumberPrefix + sequence.ToString().PadLeft(Math.Clamp(_settings.NumberPadding, 1, 12), '0');

    // ---------------------------------------------------------------------
    // Read
    // ---------------------------------------------------------------------

    public async Task<PurchaseOrderResponse> GetAsync(Guid dealId, CancellationToken cancellationToken = default)
    {
        var deal = await LoadForCallerAsync(dealId, cancellationToken);
        var po = await EnsureIssuedAsync(deal, cancellationToken);
        return Map(deal, po);
    }

    public async Task<PurchaseOrderPdf> GetPdfAsync(Guid dealId, string language, CancellationToken cancellationToken = default)
    {
        var deal = await LoadForCallerAsync(dealId, cancellationToken);
        var po = await EnsureIssuedAsync(deal, cancellationToken);
        var snapshot = Deserialize(po);

        PurchaseOrderPdfRenderer.EnsureFonts(_settings.FontDirectory);
        try
        {
            var bytes = PurchaseOrderPdfRenderer.Render(
                snapshot, language, CanSeeContact(deal),
                deal.ConfirmedByBuyerAtUtc.HasValue, deal.ConfirmedBySupplierAtUtc.HasValue,
                po.Status == PurchaseOrderStatus.Cancelled);
            return new PurchaseOrderPdf(bytes, $"{po.Number}.pdf");
        }
        catch (PdfFontMissingException ex)
        {
            _logger.LogError(ex, "PO PDF font missing for language {Language}.", language);
            throw new ConflictException("The PDF can't be generated in this language right now.").WithCode(FontMissingCode);
        }
    }

    // ---------------------------------------------------------------------
    // Issue / reissue
    // ---------------------------------------------------------------------

    public async Task<PurchaseOrder> EnsureIssuedAsync(Deal deal, CancellationToken cancellationToken = default)
    {
        var existing = await ActivePoAsync(deal.Id, cancellationToken);
        if (existing is not null) return existing;

        if (deal.Status is OrderStatus.Cancelled or OrderStatus.Legacy or OrderStatus.AwaitingQuotes or OrderStatus.QuotesReceived)
            throw new ConflictException($"No purchase order can be issued for an order in '{deal.Status}' status.").WithCode(NotAvailableCode);

        return await IssueAsync(deal, cancellationToken);
    }

    public async Task<PurchaseOrderResponse> ReissueAsync(Guid dealId, ReissuePurchaseOrderRequest request, CancellationToken cancellationToken = default)
    {
        if (!_currentUser.IsAuthenticated || !_currentUser.IsSystemAdmin)
            throw new ForbiddenException("Only platform administrators can reissue a purchase order.");

        var reason = request?.Reason?.Trim() ?? string.Empty;
        if (reason.Length is < 5 or > 300)
            throw new ValidationException(nameof(ReissuePurchaseOrderRequest.Reason), "A reason of 5–300 characters is required.", "po.reasonRequired");

        var deal = await _context.Deals.Include(d => d.StatusHistory)
            .FirstOrDefaultAsync(d => d.Id == dealId || d.DirectPurchaseId == dealId, cancellationToken)
            ?? throw new NotFoundException($"Deal with ID '{dealId}' was not found.");

        // Once money moved (deposit confirmed) the PO is the record of that payment: no reissue.
        if (deal.Status != OrderStatus.Confirmed)
            throw new ConflictException("A purchase order can only be reissued before the deposit is confirmed.").WithCode(OrderStatusTransitions.InvalidTransitionCode);

        var old = await ActivePoAsync(deal.Id, cancellationToken);
        var now = _dateTimeProvider.UtcNow;
        var userId = _currentUser.Id;

        if (old is not null)
        {
            old.Status = PurchaseOrderStatus.Cancelled;
            old.CancelledAtUtc = now;
            old.CancelledByUserId = userId;
            old.CancellationReason = reason;
        }

        // Both parties must confirm the new number again; contact details lock until they do.
        deal.ConfirmedByBuyerAtUtc = null;
        deal.ConfirmedByBuyerUserId = null;
        deal.ConfirmedBySupplierAtUtc = null;
        deal.ConfirmedBySupplierUserId = null;
        deal.ConfirmedAtUtc = null;
        deal.RecordEvent("po.reissued", OrderActor.Admin, userId, now);

        var po = await IssueAsync(deal, cancellationToken);
        if (old is not null)
        {
            old.ReplacedByPurchaseOrderId = po.Id;
            await _context.SaveChangesAsync(cancellationToken);
        }

        _logger.LogInformation("PO {Old} cancelled and reissued as {New} for deal {Deal}.", old?.Number, po.Number, deal.DealNumber);
        return Map(deal, po);
    }

    /// <summary>Allocates the next number and saves the PO (with any pending changes) in one save. Retries on a counter race.</summary>
    private async Task<PurchaseOrder> IssueAsync(Deal deal, CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            var counter = await _context.DocumentCounters.FirstOrDefaultAsync(c => c.Name == CounterName, cancellationToken);
            if (counter is null)
            {
                counter = new DocumentCounter { Name = CounterName, Value = 0 };
                _context.DocumentCounters.Add(counter);
            }

            counter.Value++;
            var now = _dateTimeProvider.UtcNow;
            var number = FormatNumber(counter.Value);
            var po = new PurchaseOrder
            {
                Id = Guid.NewGuid(),
                DealId = deal.Id,
                Number = number,
                Sequence = counter.Value,
                Status = PurchaseOrderStatus.Active,
                IssuedAtUtc = now,
                IssuedByUserId = _currentUser.Id,
            };
            po.SnapshotJson = JsonSerializer.Serialize(await BuildSnapshotAsync(deal, number, now, cancellationToken));
            _context.PurchaseOrders.Add(po);

            try
            {
                await _context.SaveChangesAsync(cancellationToken);
                _logger.LogInformation("Issued purchase order {Number} for deal {Deal}.", number, deal.DealNumber);
                return po;
            }
            catch (Exception ex) when ((ex is DbUpdateConcurrencyException || ex is DbUpdateException) && attempt < MaxAllocationAttempts)
            {
                // Another request took this number (or issued this deal's PO) first: drop our attempt and retry.
                _context.Entry(po).State = EntityState.Detached;
                _context.Entry(counter).State = EntityState.Detached;
                var issuedMeanwhile = await ActivePoAsync(deal.Id, cancellationToken);
                if (issuedMeanwhile is not null) return issuedMeanwhile;
            }
        }
    }

    private Task<PurchaseOrder?> ActivePoAsync(Guid dealId, CancellationToken cancellationToken) =>
        _context.PurchaseOrders.FirstOrDefaultAsync(p => p.DealId == dealId && p.Status == PurchaseOrderStatus.Active, cancellationToken);

    private async Task<PurchaseOrderSnapshot> BuildSnapshotAsync(Deal deal, string number, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var companies = await _context.Companies
            .AsNoTracking()
            .Include(c => c.ContactDetails)
            .Include(c => c.PrimaryContactUser)
            .Where(c => c.Id == deal.BuyerCompanyId || c.Id == deal.SupplierCompanyId)
            .ToListAsync(cancellationToken);

        PurchaseOrderParty Party(Guid id)
        {
            var c = companies.FirstOrDefault(x => x.Id == id);
            if (c is null) return new PurchaseOrderParty("—", null, null, null, null);
            var name = string.IsNullOrWhiteSpace(c.TradeName) ? c.LegalName : c.TradeName;
            var address = string.Join(", ", new[] { c.ContactDetails?.AddressLine1, c.ContactDetails?.AddressLine2 }.Where(s => !string.IsNullOrWhiteSpace(s)));
            var phone = EgyptianMobile.Normalize(c.ContactDetails?.CorporatePhone) ?? EgyptianMobile.Normalize(c.PrimaryContactUser?.PhoneNumber)
                ?? (!string.IsNullOrWhiteSpace(c.ContactDetails?.CorporatePhone) ? c.ContactDetails!.CorporatePhone : c.PrimaryContactUser?.PhoneNumber);
            return new PurchaseOrderParty(name, c.Governorate, c.City, address.Length > 0 ? address : null, string.IsNullOrWhiteSpace(phone) ? null : phone,
                string.IsNullOrWhiteSpace(c.LegalName) ? null : c.LegalName.Trim());
        }

        var lines = new List<PurchaseOrderLine>();
        bool? shippingIncluded = null;
        int? leadDays = null;
        string? paymentTerms = null;
        string? notes = null;
        string? deliveryScope = null;
        var deliveryCodes = new List<string>();
        decimal? deliveryCost = null;
        decimal? itemsTotal = null;

        if (!string.IsNullOrWhiteSpace(deal.CommercialTermsSnapshotJson))
        {
            try
            {
                using var doc = JsonDocument.Parse(deal.CommercialTermsSnapshotJson);
                var root = doc.RootElement;
                if (root.TryGetProperty("Items", out var items) && items.ValueKind == JsonValueKind.Array)
                {
                    var categoryByItem = new Dictionary<Guid, Guid>();
                    var fieldsByCategory = new Dictionary<Guid, IReadOnlyList<DealZone.Application.Rfqs.DTOs.SpecField>>();
                    if (items.EnumerateArray().Any(x => x.TryGetProperty("IsAlternative", out var a) && a.ValueKind == JsonValueKind.True) && deal.RfqId is { } rfqId)
                    {
                        categoryByItem = await _context.RfqItems.AsNoTracking().Where(r => r.RfqId == rfqId).ToDictionaryAsync(r => r.Id, r => r.CategoryId, cancellationToken);
                        fieldsByCategory = await SpecTemplates.FieldsByCategoryAsync(_context, categoryByItem.Values, cancellationToken);
                    }
                    foreach (var i in items.EnumerateArray())
                    {
                        var isAlt = i.TryGetProperty("IsAlternative", out var altFlag) && altFlag.ValueKind == JsonValueKind.True;
                        IReadOnlyList<DealZone.Application.Rfqs.DTOs.SpecValueDisplay>? altSpecs = null;
                        if (isAlt && i.TryGetProperty("AlternativeSpecValues", out var altValues) && altValues.ValueKind == JsonValueKind.Object)
                        {
                            var json = altValues.GetRawText();
                            IReadOnlyList<DealZone.Application.Rfqs.DTOs.SpecField>? fields = null;
                            if (Guid.TryParse(Str(i, "RfqItemId"), out var rfqItemId) && categoryByItem.TryGetValue(rfqItemId, out var cat))
                                fieldsByCategory.TryGetValue(cat, out fields);
                            altSpecs = SpecTemplates.Display(json, fields);
                        }
                        lines.Add(new PurchaseOrderLine(
                            Str(i, "MaterialName") ?? Str(i, "Name") ?? "—",
                            Str(i, "MaterialSpecifications") ?? Str(i, "Specifications"),
                            Dec(i, "Quantity") ?? Dec(i, "OfferedQuantity") ?? 0,
                            Dec(i, "UnitPrice") ?? 0,
                            Dec(i, "TotalPrice") ?? 0,
                            isAlt, altSpecs));
                    }
                }
                else if (root.TryGetProperty("ProductNameEn", out _)) // negotiation snapshot
                {
                    lines.Add(new PurchaseOrderLine(Str(root, "ProductNameEn") ?? "—", Str(root, "ProductSku"),
                        Dec(root, "Quantity") ?? 0, Dec(root, "UnitPrice") ?? 0, Dec(root, "TotalPrice") ?? deal.AgreedPrice));
                }
                if (root.TryGetProperty("ShippingIncluded", out var si) && si.ValueKind is JsonValueKind.True or JsonValueKind.False) shippingIncluded = si.GetBoolean();
                if (root.TryGetProperty("DeliveryLeadTimeDays", out var ld) && ld.TryGetInt32(out var d)) leadDays = d;
                paymentTerms = Str(root, "PaymentTerms");
                notes = Str(root, "Notes");
                // Item 13: delivery terms of the chosen quote
                deliveryScope = Str(root, "DeliveryScope");
                deliveryCost = Dec(root, "DeliveryCost");
                itemsTotal = Dec(root, "ItemsTotal");
                if (root.TryGetProperty("DeliveryGovernorateCodes", out var dg) && dg.ValueKind == JsonValueKind.Array)
                    deliveryCodes.AddRange(dg.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString()!));
            }
            catch (JsonException)
            {
                // Old or unexpected snapshot: fall back to one line with the agreed price.
            }
        }

        if (lines.Count == 0)
            lines.Add(new PurchaseOrderLine(deal.DealNumber, null, 1, deal.AgreedPrice, deal.AgreedPrice));

        var depositPercent = _payments.DepositPercentFor(deal.DepositPercent);
        List<DealZone.Application.Offers.DTOs.GovernorateRef>? deliveryGovernorates = null;
        if (deliveryCodes.Count > 0)
        {
            var rows = await _context.Governorates.AsNoTracking().ToListAsync(cancellationToken);
            IReadOnlyList<DealZone.Domain.Geography.Governorate> table = rows.Count > 0 ? rows : DealZone.Domain.Geography.GovernorateSeed.Egypt;
            deliveryGovernorates = deliveryCodes
                .Select(c => table.FirstOrDefault(g => string.Equals(g.Code, c, StringComparison.OrdinalIgnoreCase)) is { } g
                    ? new DealZone.Application.Offers.DTOs.GovernorateRef(g.Code, g.NameAr, g.NameEn)
                    : new DealZone.Application.Offers.DTOs.GovernorateRef(c, c, c))
                .ToList();
        }
        return new PurchaseOrderSnapshot(
            number, now, deal.DealNumber, Party(deal.BuyerCompanyId), Party(deal.SupplierCompanyId), lines,
            deal.AgreedPrice, deal.Currency, shippingIncluded, leadDays, deal.EstimatedDeliveryDateUtc, paymentTerms,
            depositPercent,
            PaymentReceiptService.ComputeDeposit(deal.AgreedPrice, depositPercent),
            PaymentReceiptService.ComputeBalance(deal.AgreedPrice, depositPercent),
            notes,
            await BuildCommissionAsync(deal.AgreedPrice, cancellationToken),
            deliveryScope,
            deliveryGovernorates,
            deliveryCost,
            itemsTotal,
            deal.BalanceDueDays);
    }

    /// <summary>
    /// The commission line of the PO: only when the commission is ON (admin switch, else the flag) and a rate is set.
    /// VAT applies to the commission only, and only when the company is VAT-registered (admin setting); otherwise it is 0.
    /// Values come from the admin table (config only as a fallback). The free-deals allowance is not applied here
    /// (it depends on delivery history); the commission record at Delivered applies it.
    /// </summary>
    internal async Task<PurchaseOrderCommission?> BuildCommissionAsync(decimal total, CancellationToken cancellationToken = default)
    {
        var v = await _commission.GetEffectiveAsync(cancellationToken);
        if (!v.IsEnabled(_features.IsEnabled(FeatureFlagNames.Commission))) return null;
        if (v.RatePercent is not { } rate || rate <= 0) return null;
        var amount = CommissionCalculator.Compute(total, rate, v.MinAmount, v.MaxAmount) ?? 0m;
        var vatPercent = v.VatRegistered ? v.VatRatePercent : 0m;
        var vat = Math.Round(amount * vatPercent / 100m, 2, MidpointRounding.AwayFromZero);
        return new PurchaseOrderCommission(rate, amount, vatPercent, vat);
    }

    // ---------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------

    private async Task<Deal> LoadForCallerAsync(Guid dealId, CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !_currentUser.Id.HasValue)
            throw new UnauthorizedException("User is not authenticated.");

        var deal = await _context.Deals.FirstOrDefaultAsync(d => d.Id == dealId || d.DirectPurchaseId == dealId, cancellationToken)
            ?? throw new NotFoundException($"Deal with ID '{dealId}' was not found.");

        if (_currentUser.IsSystemAdmin) return deal;

        var userId = _currentUser.Id.Value;
        var member = await _context.CompanyMembers.AsNoTracking()
            .FirstOrDefaultAsync(m => m.UserId == userId && m.IsActive, cancellationToken)
            ?? throw new UnauthorizedException("No active company membership found for the current user.");

        if (member.CompanyId != deal.BuyerCompanyId && member.CompanyId != deal.SupplierCompanyId)
            throw new NotFoundException($"Deal with ID '{dealId}' was not found.");

        return deal;
    }

    /// <summary>Same single rule as the rest of the site: contact data only after both confirmed (admin always).</summary>
    private bool CanSeeContact(Deal deal) => _currentUser.IsSystemAdmin || ContactVisibility.IsDealConfirmed(deal);

    private static PurchaseOrderSnapshot Deserialize(PurchaseOrder po) =>
        JsonSerializer.Deserialize<PurchaseOrderSnapshot>(po.SnapshotJson)
        ?? throw new InvalidOperationException($"Purchase order {po.Number} has no snapshot.");

    private PurchaseOrderResponse Map(Deal deal, PurchaseOrder po)
    {
        var snapshot = Deserialize(po);
        var visible = CanSeeContact(deal);
        if (!visible)
        {
            snapshot = snapshot with
            {
                Buyer = snapshot.Buyer with { Address = null, Phone = null, LegalName = null },
                Supplier = snapshot.Supplier with { Address = null, Phone = null, LegalName = null },
            };
        }

        var previous = _context.PurchaseOrders.AsNoTracking()
            .Where(p => p.DealId == deal.Id && p.Id != po.Id)
            .OrderBy(p => p.Sequence)
            .Select(p => new PurchaseOrderHistoryItem(p.Number, p.IssuedAtUtc, p.CancelledAtUtc, p.CancellationReason))
            .ToList();

        return new PurchaseOrderResponse(
            po.Id, deal.Id, po.Number, po.Status.ToString(), po.IssuedAtUtc,
            deal.ConfirmedByBuyerAtUtc.HasValue, deal.ConfirmedBySupplierAtUtc.HasValue,
            deal.IsPurchaseOrderConfirmed, visible, snapshot, previous);
    }

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(v.GetString()) ? v.GetString() : null;

    private static decimal? Dec(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDecimal(out var d) ? d : null;
}
