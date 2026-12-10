using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Localization;
using DealZone.Application.Common.Privacy;
using DealZone.Application.Shipping.DTOs;
using DealZone.Application.Shipping.Tracking;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Notifications;
using DealZone.Domain.Shipping;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Shipping;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// Provider-ready shipment tracking (item 16). One timeline of <see cref="ShipmentEvent"/> rows whatever the source.
/// A shipment "Delivered" from the supplier never completes the order: the buyer's own confirmation
/// (<c>DealService.MarkDeliveredAsync</c>) does.
/// </summary>
public class ShipmentTrackingService : IShipmentTrackingService
{
    private const string PhotoFolder = "shipment-photos";
    private const int NoteMaxLength = 1000;
    private const int RawPayloadMaxChars = 20_000;
    private static readonly Regex PhonePattern = new(@"^\+?[0-9][0-9\s\-]{6,19}$", RegexOptions.Compiled);

    private readonly DealZoneDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IFileStorageService _fileStorage;
    private readonly INotificationService _notifications;
    private readonly IDateTimeProvider _clock;
    private readonly IShipmentProviderRegistry _registry;
    private readonly ShippingSettings _settings;
    private readonly PaymentSettings _paymentSettings;
    private readonly ILogger<ShipmentTrackingService> _logger;

    public ShipmentTrackingService(
        DealZoneDbContext context,
        ICurrentUser currentUser,
        IFileStorageService fileStorage,
        INotificationService notifications,
        IDateTimeProvider clock,
        IShipmentProviderRegistry registry,
        IOptions<ShippingSettings> settings,
        IOptions<PaymentSettings> paymentSettings,
        ILogger<ShipmentTrackingService> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _fileStorage = fileStorage;
        _notifications = notifications;
        _clock = clock;
        _registry = registry;
        _settings = settings.Value;
        _paymentSettings = paymentSettings.Value;
        _logger = logger;
    }

    // ---------------------------------------------------------------------
    // Read
    // ---------------------------------------------------------------------

    public async Task<DealShipmentTrackingResponse> GetForDealAsync(Guid dealId, CancellationToken cancellationToken = default)
    {
        var (deal, caller) = await LoadDealForCallerAsync(dealId, cancellationToken);
        var shipments = await _context.Shipments.AsNoTracking()
            .Include(s => s.Events)
            .Where(s => s.DealId == deal.Id)
            .OrderByDescending(s => s.CreatedAtUtc)
            .ToListAsync(cancellationToken);

        var canOpen = CanOperate(caller) && IsReadyForShipment(deal) && !shipments.Any(IsActive);
        return new DealShipmentTrackingResponse(canOpen, caller.IsSupplier, shipments.Select(s => Map(s, deal, caller)).ToList());
    }

    public async Task<ShipmentPhotoResult> GetPhotoAsync(Guid shipmentId, Guid eventId, CancellationToken cancellationToken = default)
    {
        var (shipment, deal, caller) = await LoadShipmentForCallerAsync(shipmentId, tracking: false, cancellationToken);
        if (!DriverDetailsVisible(deal, caller))
            throw new NotFoundException("The photo was not found.");

        var evt = shipment.Events.FirstOrDefault(e => e.Id == eventId && e.PhotoUrl != null)
            ?? throw new NotFoundException("The photo was not found.");

        try
        {
            var stream = await _fileStorage.RetrieveAsync(evt.PhotoUrl!, cancellationToken);
            var ext = evt.PhotoContentType == "application/pdf" ? ".pdf" : evt.PhotoContentType == "image/png" ? ".png" : ".jpg";
            return new ShipmentPhotoResult(stream, evt.PhotoContentType ?? "application/octet-stream", $"shipment-{shipment.ShipmentNumber}{ext}");
        }
        catch (FileNotFoundException)
        {
            throw new NotFoundException("The photo file is missing from storage.");
        }
    }

    // ---------------------------------------------------------------------
    // Open
    // ---------------------------------------------------------------------

    public async Task<ShipmentTrackingResponse> OpenAsync(Guid dealId, OpenShipmentRequest request, CancellationToken cancellationToken = default)
    {
        var (deal, caller) = await LoadDealForCallerAsync(dealId, cancellationToken, tracking: true);
        RequireOperator(caller);

        if (!IsReadyForShipment(deal))
        {
            throw new ConflictException($"A shipment can only be opened when the deposit is confirmed. Current status: '{deal.Status}'.")
                .WithCode(ErrorCodes.ShipmentDealNotReady);
        }

        var existing = await _context.Shipments.Where(s => s.DealId == deal.Id).ToListAsync(cancellationToken);
        if (existing.Any(IsActive))
            throw new ConflictException("An active shipment already exists for this order.").WithCode(ErrorCodes.ShipmentAlreadyActive);

        var providerCode = string.IsNullOrWhiteSpace(request?.ProviderCode) ? ManualProvider.ProviderCode : request!.ProviderCode!.Trim().ToLowerInvariant();
        var provider = _registry.Find(providerCode)
            ?? throw new ValidationException(nameof(OpenShipmentRequest.ProviderCode), "This shipping provider is not available.", ErrorCodes.ShipmentProviderUnavailable);

        var now = _clock.UtcNow;
        var shipment = new Shipment
        {
            Id = Guid.NewGuid(),
            ShipmentNumber = $"SHIP-{now:yyyyMM}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}",
            DealId = deal.Id,
            Arrangement = ShippingArrangement.SupplierArranged,
            PickupAddress = string.Empty,   // legacy required columns; addresses are contact data and live on the order
            DeliveryAddress = string.Empty,
            TrackingStatus = ShipmentTrackingStatus.Preparing,
            Status = ShipmentTrackingStatuses.ToLegacy(ShipmentTrackingStatus.Preparing),
            LastUpdateAt = now,
            CreatedAtUtc = now,
        };

        if (provider.Code == ManualProvider.ProviderCode)
        {
            shipment.Source = ShipmentSource.Manual;
        }
        else
        {
            var created = await provider.CreateShipmentAsync(new ProviderShipmentRequest(shipment.Id, shipment.ShipmentNumber, deal.Id), cancellationToken);
            shipment.Source = ShipmentSource.Partner;
            shipment.ProviderCode = provider.Code;
            shipment.ExternalTrackingNumber = created.ExternalTrackingNumber;
        }

        var first = NewEvent(shipment, ShipmentTrackingStatus.Preparing, now, null, CallerOrigin(caller));
        first.ActorUserId = _currentUser.Id;
        _context.Shipments.Add(shipment);
        _context.ShipmentEvents.Add(first);
        deal.StartedAtUtc ??= now;
        deal.StartedByUserId ??= _currentUser.Id;
        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Shipment {ShipmentNumber} opened for deal {DealNumber} ({Source}).", shipment.ShipmentNumber, deal.DealNumber, shipment.Source);
        await NotifyBuyerAsync(deal, shipment, ShipmentTrackingStatus.Preparing, first.Id, cancellationToken);
        return Map(shipment, deal, caller);
    }

    // ---------------------------------------------------------------------
    // Manual update (supplier one tap, or admin)
    // ---------------------------------------------------------------------

    public async Task<ShipmentTrackingResponse> UpdateAsync(
        Guid shipmentId,
        ShipmentUpdateRequest request,
        Stream? photo,
        string? photoFileName,
        long photoLength,
        CancellationToken cancellationToken = default)
    {
        var (shipment, deal, caller) = await LoadShipmentForCallerAsync(shipmentId, tracking: true, cancellationToken);
        RequireOperator(caller);

        if (shipment.Source == ShipmentSource.Partner && !caller.IsAdmin)
            throw new ForbiddenException("This shipment is updated by the shipping partner.");

        if (!Enum.TryParse<ShipmentTrackingStatus>(request.Status, true, out var status) || !Enum.IsDefined(status)
            || status == ShipmentTrackingStatus.Legacy || int.TryParse(request.Status, out _))
            throw new ValidationException(nameof(request.Status), $"Unknown shipment status '{request.Status}'.", ErrorCodes.ShipmentStatusInvalid);

        if (!ShipmentTrackingStatuses.CanTransition(shipment.TrackingStatus, status))
        {
            throw new ConflictException($"A shipment can't move from '{shipment.TrackingStatus}' to '{status}'.")
                .WithCode(ErrorCodes.ShipmentTransitionInvalid);
        }

        var now = _clock.UtcNow;
        var note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim();
        if (note is { Length: > NoteMaxLength })
            throw new ValidationException(nameof(request.Note), $"The note must not exceed {NoteMaxLength} characters.", ErrorCodes.ShipmentNoteInvalid);

        var driverName = Clean(request.DriverName) ?? shipment.DriverName;
        var driverPhone = Clean(request.DriverPhone) ?? shipment.DriverPhone;
        var plate = Clean(request.VehiclePlate) ?? shipment.VehiclePlate;
        var eta = request.Eta ?? shipment.Eta;

        if (driverName is not null && (driverName.Length < 2 || driverName.Length > 100))
            throw new ValidationException(nameof(request.DriverName), "The driver name must be 2–100 characters.", ErrorCodes.ShipmentDriverInvalid);
        if (driverPhone is not null && !PhonePattern.IsMatch(driverPhone))
            throw new ValidationException(nameof(request.DriverPhone), "The driver phone number is not valid.", ErrorCodes.ShipmentDriverInvalid);
        if (plate is not null && (plate.Length < 2 || plate.Length > 30))
            throw new ValidationException(nameof(request.VehiclePlate), "The vehicle plate must be 2–30 characters.", ErrorCodes.ShipmentDriverInvalid);
        if (request.Eta is { } newEta && newEta <= now)
            throw new ValidationException(nameof(request.Eta), "The expected delivery time must be in the future.", ErrorCodes.ShipmentEtaInvalid);

        if (status == ShipmentTrackingStatus.OutForDelivery &&
            (driverName is null || driverPhone is null || plate is null || eta is null))
        {
            throw new ValidationException("Driver", "Driver name, phone, vehicle plate and the expected delivery time are required.", ErrorCodes.ShipmentDriverRequired);
        }

        var liveLink = ValidateLiveLink(request.LiveLocationUrl);

        string? storageKey = null;
        string? photoContentType = null;
        if (photo is not null && photoLength > 0)
        {
            if (status != ShipmentTrackingStatus.OutForDelivery)
                throw new ValidationException("File", "A photo can only be added when the shipment goes out for delivery.", ErrorCodes.ShipmentStatusInvalid);

            var (extension, contentType) = PaymentReceiptService.ValidateFile(photo, photoFileName ?? string.Empty, photoLength, _paymentSettings.MaxReceiptSizeBytes);
            storageKey = await _fileStorage.StoreAsync(deal.BuyerCompanyId, PhotoFolder, extension, photo, cancellationToken);
            photoContentType = contentType;
        }

        var statusChanged = status != shipment.TrackingStatus;
        if (request.Eta.HasValue && request.Eta != shipment.Eta) shipment.EtaAlertSentAtUtc = null;
        shipment.DriverName = driverName;
        shipment.DriverPhone = driverPhone;
        shipment.VehiclePlate = plate;
        shipment.Eta = eta;
        shipment.EstimatedDeliveryDateUtc = eta;
        if (liveLink is not null)
        {
            shipment.LiveLocationUrl = liveLink;
            if (shipment.Source == ShipmentSource.Manual) shipment.Source = ShipmentSource.LiveLink;
        }

        var evt = NewEvent(shipment, status, now, note, CallerOrigin(caller));
        evt.ActorUserId = _currentUser.Id;
        evt.PhotoUrl = storageKey;
        evt.PhotoContentType = photoContentType;
        _context.ShipmentEvents.Add(evt);
        ApplyStatus(shipment, status, now);

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            if (storageKey is not null) await _fileStorage.DeleteAsync(storageKey, CancellationToken.None);
            throw;
        }

        await NotifyBuyerAsync(deal, shipment, status, evt.Id, cancellationToken, statusChanged);
        return Map(shipment, deal, caller);
    }

    // ---------------------------------------------------------------------
    // Partner: webhook, polling
    // ---------------------------------------------------------------------

    public async Task<WebhookResult> HandleWebhookAsync(
        string providerCode,
        IReadOnlyDictionary<string, string> headers,
        byte[] body,
        CancellationToken cancellationToken = default)
    {
        var provider = _registry.Find(providerCode)
            ?? throw new NotFoundException("Unknown shipping provider.").WithCode(ErrorCodes.ShipmentProviderUnavailable);

        if (!provider.VerifyWebhook(headers, body))
        {
            _logger.LogWarning("Rejected a {Provider} webhook with an invalid signature.", provider.Code);
            throw new UnauthorizedException("Invalid webhook signature.").WithCode(ErrorCodes.ShipmentSignatureInvalid);
        }

        IReadOnlyList<ProviderEventData> events;
        try
        {
            events = provider.ParseWebhook(body);
        }
        catch (Exception ex) when (ex is JsonException or FormatException or NotSupportedException)
        {
            throw new ValidationException("Body", "The webhook body could not be read.", ErrorCodes.ShipmentStatusInvalid);
        }

        var raw = Encoding.UTF8.GetString(body);
        if (raw.Length > RawPayloadMaxChars) raw = raw[..RawPayloadMaxChars];

        int applied = 0, duplicates = 0;
        foreach (var data in events)
        {
            var outcome = await ApplyProviderEventAsync(provider, data, raw, cancellationToken);
            if (outcome == ProviderEventOutcome.Applied) applied++;
            else if (outcome == ProviderEventOutcome.Duplicate) duplicates++;
        }

        return new WebhookResult(events.Count, applied, duplicates);
    }

    public async Task<int> PollPartnerShipmentsAsync(int batchSize, CancellationToken cancellationToken = default)
    {
        var enabled = _registry.Enabled().Where(p => p.Code != ManualProvider.ProviderCode).ToList();
        if (enabled.Count == 0) return 0;

        var codes = enabled.Select(p => p.Code).ToList();
        var shipments = await _context.Shipments.AsNoTracking()
            .Where(s => s.Source == ShipmentSource.Partner && s.ProviderCode != null && codes.Contains(s.ProviderCode)
                        && s.ExternalTrackingNumber != null
                        && s.TrackingStatus != ShipmentTrackingStatus.Delivered
                        && s.TrackingStatus != ShipmentTrackingStatus.Returned
                        && s.TrackingStatus != ShipmentTrackingStatus.Legacy)
            .OrderBy(s => s.LastUpdateAt)
            .Take(Math.Max(1, batchSize))
            .Select(s => new { s.ProviderCode, s.ExternalTrackingNumber })
            .ToListAsync(cancellationToken);

        var applied = 0;
        foreach (var s in shipments)
        {
            var provider = enabled.First(p => p.Code == s.ProviderCode);
            try
            {
                var status = await provider.GetStatusAsync(s.ExternalTrackingNumber!, cancellationToken);
                var data = new ProviderEventData(
                    s.ExternalTrackingNumber!, status.RawStatus,
                    $"poll:{status.RawStatus}:{status.OccurredAtUtc:O}", status.OccurredAtUtc, status.Note);
                if (await ApplyProviderEventAsync(provider, data, null, cancellationToken) == ProviderEventOutcome.Applied)
                    applied++;
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Polling {Provider} failed for one shipment.", s.ProviderCode);
            }
        }
        return applied;
    }

    private enum ProviderEventOutcome { Applied, Duplicate, Ignored }

    private async Task<ProviderEventOutcome> ApplyProviderEventAsync(
        IShipmentTrackingProvider provider, ProviderEventData data, string? rawPayload, CancellationToken cancellationToken)
    {
        var shipment = await _context.Shipments
            .Include(s => s.Events)
            .Include(s => s.Deal)
            .FirstOrDefaultAsync(s => s.ProviderCode == provider.Code && s.ExternalTrackingNumber == data.ExternalTrackingNumber, cancellationToken);
        if (shipment is null)
        {
            _logger.LogWarning("A {Provider} event referred to an unknown tracking number; ignored.", provider.Code);
            return ProviderEventOutcome.Ignored;
        }

        var occurred = data.OccurredAtUtc ?? _clock.UtcNow;
        var externalId = !string.IsNullOrWhiteSpace(data.ExternalEventId)
            ? data.ExternalEventId!.Trim()
            : Hash($"{data.ExternalTrackingNumber}|{data.RawStatus}|{occurred:O}");
        if (externalId.Length > 100) externalId = Hash(externalId);

        if (shipment.Events.Any(e => e.ExternalEventId == externalId))
            return ProviderEventOutcome.Duplicate;

        var mapped = provider.MapStatus(data.RawStatus);
        // The event is always kept; the status only moves along allowed transitions (partners can send out of order).
        var moves = mapped is { } m && ShipmentTrackingStatuses.CanTransition(shipment.TrackingStatus, m);
        var eventStatus = moves ? mapped!.Value : shipment.TrackingStatus;

        var now = _clock.UtcNow;
        var evt = NewEvent(shipment, eventStatus, occurred, data.Note, ShipmentEventOrigin.Provider);
        evt.ExternalEventId = externalId;
        evt.RawPayload = rawPayload;
        evt.Lat = data.Lat;
        evt.Lng = data.Lng;
        _context.ShipmentEvents.Add(evt);

        var statusChanged = moves && mapped != shipment.TrackingStatus;
        if (moves) ApplyStatus(shipment, mapped!.Value, now);
        else shipment.LastUpdateAt = now;
        if (data.Lat.HasValue && data.Lng.HasValue) { shipment.LastLat = data.Lat; shipment.LastLng = data.Lng; }

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            // Two deliveries of the same event raced: the unique index let one through.
            _context.Entry(evt).State = EntityState.Detached;
            return ProviderEventOutcome.Duplicate;
        }

        if (statusChanged)
            await NotifyBuyerAsync(shipment.Deal, shipment, shipment.TrackingStatus, evt.Id, cancellationToken);
        return ProviderEventOutcome.Applied;
    }

    // ---------------------------------------------------------------------
    // ETA alert (admin)
    // ---------------------------------------------------------------------

    public async Task<int> AlertOverdueEtasAsync(int batchSize, CancellationToken cancellationToken = default)
    {
        var cutoff = _clock.UtcNow.AddMinutes(-Math.Max(0, _settings.EtaAlertGraceMinutes));
        var overdue = await _context.Shipments
            .Include(s => s.Deal)
            .Where(s => s.Eta != null && s.Eta < cutoff
                        && (s.LastUpdateAt == null || s.LastUpdateAt < s.Eta)
                        && s.EtaAlertSentAtUtc == null
                        && s.TrackingStatus != ShipmentTrackingStatus.Delivered
                        && s.TrackingStatus != ShipmentTrackingStatus.Returned
                        && s.TrackingStatus != ShipmentTrackingStatus.Legacy
                        && s.TrackingStatus != ShipmentTrackingStatus.Failed)
            .OrderBy(s => s.Eta)
            .Take(Math.Max(1, batchSize))
            .ToListAsync(cancellationToken);
        if (overdue.Count == 0) return 0;

        var adminIds = await _context.Users.Where(u => u.IsSystemAdmin && u.IsActive).Select(u => u.Id).ToListAsync(cancellationToken);
        var now = _clock.UtcNow;
        foreach (var shipment in overdue)
        {
            shipment.EtaAlertSentAtUtc = now;
            foreach (var adminId in adminIds)
            {
                await _notifications.CreateLocalizedNotificationAsync(
                    adminId, NotificationType.ShipmentStatusChanged,
                    new LocalizedText("notif.shipmentEtaOverdue", new Dictionary<string, string> { ["number"] = await OrderReference.NumberAsync(_context, shipment.Deal, cancellationToken) }),
                    "Deal", shipment.DealId, $"shipment_eta_overdue_{shipment.Id}_{adminId}", cancellationToken);
            }
        }
        await _context.SaveChangesAsync(cancellationToken);
        return overdue.Count;
    }

    // ---------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------

    private sealed record Caller(bool IsAdmin, bool IsBuyer, bool IsSupplier, CompanyMember? Member);

    private static bool IsActive(Shipment s) =>
        s.TrackingStatus is not (ShipmentTrackingStatus.Failed or ShipmentTrackingStatus.Returned or ShipmentTrackingStatus.Legacy);

    private static bool IsReadyForShipment(Deal deal) => deal.IsPurchaseOrderConfirmed && deal.Status == OrderStatus.DepositPaid;

    private static bool CanOperate(Caller caller) =>
        caller.IsAdmin || (caller.IsSupplier && caller.Member is not null &&
                           caller.Member.Role is CompanyRole.Owner or CompanyRole.Admin or CompanyRole.SalesManager);

    private static void RequireOperator(Caller caller)
    {
        if (!CanOperate(caller))
            throw new ForbiddenException("Only supplier Owners, Admins, or Sales Managers can update the shipment.");
    }

    private static ShipmentEventOrigin CallerOrigin(Caller caller) => caller.IsAdmin ? ShipmentEventOrigin.Admin : ShipmentEventOrigin.Supplier;

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value))).ToLowerInvariant()[..40];

    private static ShipmentEvent NewEvent(Shipment shipment, ShipmentTrackingStatus status, DateTimeOffset at, string? note, ShipmentEventOrigin origin) =>
        new() { Id = Guid.NewGuid(), ShipmentId = shipment.Id, Shipment = shipment, Status = status, Timestamp = at, Note = note, Origin = origin };

    private static void ApplyStatus(Shipment shipment, ShipmentTrackingStatus status, DateTimeOffset now)
    {
        shipment.TrackingStatus = status;
        shipment.Status = ShipmentTrackingStatuses.ToLegacy(status);
        shipment.LastUpdateAt = now;
        if (status == ShipmentTrackingStatus.Delivered) shipment.ActualDeliveryDateUtc = now;
    }

    /// <summary>https only, host (or sub-domain) from configuration, no credentials in the link. Null = no change.</summary>
    private string? ValidateLiveLink(string? value)
    {
        var link = Clean(value);
        if (link is null) return null;

        if (link.Length > 500 || !Uri.TryCreate(link, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps || !string.IsNullOrEmpty(uri.UserInfo))
            throw new ValidationException(nameof(ShipmentUpdateRequest.LiveLocationUrl), "The location link must be a valid https link.", ErrorCodes.ShipmentLinkInvalid);

        var host = uri.Host.ToLowerInvariant();
        var allowed = _settings.LiveLinkAllowedHosts.Any(h =>
            !string.IsNullOrWhiteSpace(h) && (host == h.Trim().ToLowerInvariant() || host.EndsWith("." + h.Trim().ToLowerInvariant(), StringComparison.Ordinal)));
        if (!allowed)
            throw new ValidationException(nameof(ShipmentUpdateRequest.LiveLocationUrl), "This link's website is not accepted for live location.", ErrorCodes.ShipmentLinkDomain);

        return uri.AbsoluteUri;
    }

    /// <summary>The single contact-visibility rule: the supplier sees its own data, the buyer only after both confirmed the PO.</summary>
    private static bool DriverDetailsVisible(Deal deal, Caller caller) =>
        ContactVisibility.CanSeeCompanyContact(caller.Member?.CompanyId, deal.SupplierCompanyId, caller.IsAdmin, deal);

    private async Task NotifyBuyerAsync(
        Deal deal, Shipment shipment, ShipmentTrackingStatus status, Guid eventId, CancellationToken cancellationToken, bool statusChanged = true)
    {
        if (!statusChanged) return;
        try
        {
            var args = new Dictionary<string, string>
            {
                ["number"] = await OrderReference.NumberAsync(_context, deal, cancellationToken),
                ["status"] = $"@shipment.status.{status}",
            };
            // Delivered by the supplier only asks the buyer to confirm; it never completes the order.
            var template = status == ShipmentTrackingStatus.Delivered
                ? new LocalizedText("notif.shipmentDelivered", args)
                : new LocalizedText("notif.shipmentStatus", args);
            await _notifications.CreateLocalizedNotificationsForCompanyMembersAsync(
                deal.BuyerCompanyId, null, NotificationType.ShipmentStatusChanged, template,
                "Deal", deal.Id, $"shipment_event_{eventId}", cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // A notification problem never undoes the shipment update.
            _logger.LogError(ex, "Could not notify the buyer about shipment {ShipmentNumber}.", shipment.ShipmentNumber);
        }
    }

    private async Task<(Deal Deal, Caller Caller)> LoadDealForCallerAsync(Guid dealId, CancellationToken cancellationToken, bool tracking = false)
    {
        if (!_currentUser.IsAuthenticated || !_currentUser.Id.HasValue)
            throw new UnauthorizedException("User is not authenticated.");

        IQueryable<Deal> query = _context.Deals;
        if (!tracking) query = query.AsNoTracking();
        var deal = await query.FirstOrDefaultAsync(d => d.Id == dealId || d.DirectPurchaseId == dealId, cancellationToken)
            ?? throw new NotFoundException($"Deal with ID '{dealId}' was not found.");
        return (deal, await ResolveCallerAsync(deal, cancellationToken));
    }

    private async Task<(Shipment Shipment, Deal Deal, Caller Caller)> LoadShipmentForCallerAsync(Guid shipmentId, bool tracking, CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !_currentUser.Id.HasValue)
            throw new UnauthorizedException("User is not authenticated.");

        IQueryable<Shipment> query = _context.Shipments.Include(s => s.Events).Include(s => s.Deal);
        if (!tracking) query = query.AsNoTracking();
        var shipment = await query.FirstOrDefaultAsync(s => s.Id == shipmentId, cancellationToken)
            ?? throw new NotFoundException($"Shipment with ID '{shipmentId}' was not found.");
        return (shipment, shipment.Deal, await ResolveCallerAsync(shipment.Deal, cancellationToken, $"Shipment with ID '{shipmentId}' was not found."));
    }

    private async Task<Caller> ResolveCallerAsync(Deal deal, CancellationToken cancellationToken, string? hideAs = null)
    {
        if (_currentUser.IsSystemAdmin) return new Caller(true, false, false, null);

        var userId = _currentUser.Id!.Value;
        var member = await _context.CompanyMembers.Include(m => m.Company)
            .FirstOrDefaultAsync(m => m.UserId == userId && m.IsActive, cancellationToken)
            ?? throw new UnauthorizedException("No active company membership found for the current user.");
        if (member.Company is null || !member.Company.CanPerformCommercialActivities)
            throw new ForbiddenException("Only verified and approved companies are authorized to perform commercial marketplace activities.");

        var isBuyer = deal.BuyerCompanyId == member.CompanyId;
        var isSupplier = deal.SupplierCompanyId == member.CompanyId;
        if (!isBuyer && !isSupplier)
            throw new NotFoundException(hideAs ?? $"Deal with ID '{deal.Id}' was not found."); // don't reveal other companies' orders
        return new Caller(false, isBuyer, isSupplier, member);
    }

    private ShipmentTrackingResponse Map(Shipment shipment, Deal deal, Caller caller)
    {
        var visible = DriverDetailsVisible(deal, caller);
        var timeline = shipment.Events.OrderBy(e => e.Timestamp).ThenBy(e => e.Id)
            .Select(e => new ShipmentTimelineItem(e.Id, e.Status.ToString(), e.Timestamp, e.Note, visible && e.PhotoUrl != null, e.Origin.ToString(), e.Lat, e.Lng))
            .ToList();
        if (timeline.Count == 0) timeline = LegacyTimeline(shipment);

        var canConfirm = caller.IsBuyer && caller.Member is not null &&
                         caller.Member.Role is CompanyRole.Owner or CompanyRole.Admin or CompanyRole.ProcurementManager
                         && shipment.TrackingStatus == ShipmentTrackingStatus.Delivered && deal.Status == OrderStatus.DepositPaid;
        var canUpdate = CanOperate(caller) && !ShipmentTrackingStatuses.IsTerminal(shipment.TrackingStatus)
                        && (shipment.Source != ShipmentSource.Partner || caller.IsAdmin);

        return new ShipmentTrackingResponse(
            shipment.Id, deal.Id, deal.DealNumber, shipment.ShipmentNumber,
            shipment.TrackingStatus.ToString(), shipment.Source.ToString(),
            shipment.Eta ?? shipment.EstimatedDeliveryDateUtc, shipment.LastUpdateAt,
            visible ? shipment.DriverName : null,
            visible ? shipment.DriverPhone : null,
            visible ? shipment.VehiclePlate : null,
            visible ? shipment.LiveLocationUrl : null,
            visible, canUpdate, canConfirm, timeline,
            canUpdate
                ? Enum.GetValues<ShipmentTrackingStatus>()
                    .Where(n => n != ShipmentTrackingStatus.Legacy && n != shipment.TrackingStatus && ShipmentTrackingStatuses.CanTransition(shipment.TrackingStatus, n))
                    .Select(n => n.ToString()).ToList()
                : []);
    }

    /// <summary>Old shipments only have the JSON log: show it through the same timeline shape.</summary>
    private static List<ShipmentTimelineItem> LegacyTimeline(Shipment shipment)
    {
        try
        {
            var old = JsonSerializer.Deserialize<List<ShipmentTrackingEventDto>>(shipment.TrackingEventsJson) ?? [];
            return old.Select(e => new ShipmentTimelineItem(
                    Guid.Empty,
                    Enum.TryParse<ShipmentStatus>(e.Status, true, out var s) ? ShipmentTrackingStatuses.FromLegacy(s).ToString() : nameof(ShipmentTrackingStatus.Legacy),
                    e.TimestampUtc, e.Description, false, nameof(ShipmentEventOrigin.Admin), null, null))
                .ToList();
        }
        catch (JsonException)
        {
            return [];
        }
    }
}
