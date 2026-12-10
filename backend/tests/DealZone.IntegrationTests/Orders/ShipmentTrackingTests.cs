using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Localization;
using DealZone.Application.Shipping.Tracking;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Identity;
using DealZone.Domain.Shipping;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Services;
using DealZone.Infrastructure.Shipping;
using DealZone.IntegrationTests.Privacy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using MsOptions = Microsoft.Extensions.Options.Options;

namespace DealZone.IntegrationTests.Orders;

/// <summary>Item 16: shipment tracking (manual, live link, partner webhook), visibility and the delivery rule.</summary>
public class ShipmentTrackingTests : OrderFlowTestBase
{
    private const string Secret = "unit-test-secret";
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4];

    private readonly MemStorage _storage = new();
    private readonly List<LocalizedText> _sent = [];

    private ShipmentTrackingService Tracking(ShippingSettings? settings = null) => new(
        Db, User, _storage, RecordingNotifications(), Clock,
        new FakeRegistry(),
        MsOptions.Create(settings ?? new ShippingSettings { LiveLinkAllowedHosts = ["google.com", "wa.me"] }),
        new UploadValidator(MsOptions.Create(new UploadSettings())),
        NullLogger<ShipmentTrackingService>.Instance);

    private INotificationService RecordingNotifications()
    {
        var proxy = DispatchProxy.Create<INotificationService, Recorder>();
        ((Recorder)(object)proxy).Sent = _sent;
        return proxy;
    }

    private Deal PaidDeal() => NewDeal(OrderStatus.DepositPaid, poConfirmed: true);

    private static ShipmentUpdateRequest Out(string? link = null) => new(
        "OutForDelivery", "on the way", Clock0().AddHours(5), "Ahmed Ali", "+201001234567", "ABC 1234", link);

    private static DateTimeOffset Clock0() => new FixedClock().UtcNow;

    private async Task<Guid> OpenManualAsync(Deal deal)
    {
        ActAsSupplier();
        return (await Tracking().OpenAsync(deal.Id, new OpenShipmentRequest())).Id;
    }

    // ----- status mapping -------------------------------------------------------------------------------

    [Theory]
    [InlineData(ShipmentStatus.Pending, ShipmentTrackingStatus.Preparing)]
    [InlineData(ShipmentStatus.Assigned, ShipmentTrackingStatus.Preparing)]
    [InlineData(ShipmentStatus.PickedUp, ShipmentTrackingStatus.InTransit)]
    [InlineData(ShipmentStatus.InTransit, ShipmentTrackingStatus.InTransit)]
    [InlineData(ShipmentStatus.OutForDelivery, ShipmentTrackingStatus.OutForDelivery)]
    [InlineData(ShipmentStatus.Delivered, ShipmentTrackingStatus.Delivered)]
    [InlineData(ShipmentStatus.Failed, ShipmentTrackingStatus.Failed)]
    [InlineData(ShipmentStatus.Cancelled, ShipmentTrackingStatus.Legacy)]
    public void LegacyStatus_MapsToNormalized_AndUnclearOnesBecomeLegacy(ShipmentStatus old, ShipmentTrackingStatus expected) =>
        Assert.Equal(expected, ShipmentTrackingStatuses.FromLegacy(old));

    [Fact]
    public void Transitions_TerminalStatesAreFinal_AndFailedCanRetry()
    {
        Assert.False(ShipmentTrackingStatuses.CanTransition(ShipmentTrackingStatus.Delivered, ShipmentTrackingStatus.InTransit));
        Assert.False(ShipmentTrackingStatuses.CanTransition(ShipmentTrackingStatus.Returned, ShipmentTrackingStatus.Preparing));
        Assert.False(ShipmentTrackingStatuses.CanTransition(ShipmentTrackingStatus.Preparing, ShipmentTrackingStatus.Delivered));
        Assert.True(ShipmentTrackingStatuses.CanTransition(ShipmentTrackingStatus.Failed, ShipmentTrackingStatus.OutForDelivery));
        Assert.True(ShipmentTrackingStatuses.CanTransition(ShipmentTrackingStatus.InTransit, ShipmentTrackingStatus.InTransit));
    }

    [Fact]
    public void ProviderStatusMapping_UnknownCodeMapsToNull()
    {
        var provider = new FakeProvider();
        Assert.Equal(ShipmentTrackingStatus.InTransit, provider.MapStatus("moving"));
        Assert.Null(provider.MapStatus("something-new"));
        Assert.Equal(ShipmentTrackingStatus.Delayed, new ManualProvider().MapStatus("delayed"));
        Assert.Null(new ManualProvider().MapStatus("3"));
        Assert.Null(new BostaProvider().MapStatus("anything"));
    }

    // ----- opening --------------------------------------------------------------------------------------

    [Theory]
    [InlineData(OrderStatus.Confirmed)]
    [InlineData(OrderStatus.Delivered)]
    public async Task Open_BeforeDepositPaid_Returns409(OrderStatus status)
    {
        var deal = NewDeal(status, poConfirmed: true);
        ActAsSupplier();
        var ex = await Assert.ThrowsAsync<ConflictException>(() => Tracking().OpenAsync(deal.Id, new OpenShipmentRequest()));
        Assert.Equal(ErrorCodes.ShipmentDealNotReady, ex.GetCode());
        Assert.Empty(Db.Shipments);
    }

    [Fact]
    public async Task Open_OnDepositPaid_CreatesPreparingShipment_NotifiesBuyer_AndOnlyOneActive()
    {
        var deal = PaidDeal();
        var id = await OpenManualAsync(deal);

        var shipment = Db.Shipments.AsNoTracking().Single(s => s.Id == id);
        Assert.Equal(ShipmentTrackingStatus.Preparing, shipment.TrackingStatus);
        Assert.Equal(ShipmentSource.Manual, shipment.Source);
        Assert.Contains(_sent, t => t.Key == "notif.shipmentStatus");

        var again = await Assert.ThrowsAsync<ConflictException>(() => Tracking().OpenAsync(deal.Id, new OpenShipmentRequest()));
        Assert.Equal(ErrorCodes.ShipmentAlreadyActive, again.GetCode());
    }

    [Fact]
    public async Task Open_ByBuyerOrOutsider_IsRejected()
    {
        var deal = PaidDeal();
        ActAsBuyer();
        await Assert.ThrowsAsync<ForbiddenException>(() => Tracking().OpenAsync(deal.Id, new OpenShipmentRequest()));
        ActAsOutsider();
        await Assert.ThrowsAsync<NotFoundException>(() => Tracking().OpenAsync(deal.Id, new OpenShipmentRequest()));
    }

    [Fact]
    public async Task Open_WithDisabledPartner_IsRejected()
    {
        var deal = PaidDeal();
        ActAsSupplier();
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Tracking().OpenAsync(deal.Id, new OpenShipmentRequest("bosta")));
        Assert.Contains(ErrorCodes.ShipmentProviderUnavailable, ex.ErrorCodes.Values.SelectMany(v => v));
    }

    // ----- manual updates -------------------------------------------------------------------------------

    [Fact]
    public async Task OutForDelivery_RequiresDriverDetailsAndEta()
    {
        var deal = PaidDeal();
        var id = await OpenManualAsync(deal);
        var ex = await Assert.ThrowsAsync<ValidationException>(() =>
            Tracking().UpdateAsync(id, new ShipmentUpdateRequest("OutForDelivery"), null, null, 0));
        Assert.Contains(ErrorCodes.ShipmentDriverRequired, ex.ErrorCodes.Values.SelectMany(v => v));
    }

    [Fact]
    public async Task OutForDelivery_WithDriverAndPhoto_StoresEventAndPhoto()
    {
        var deal = PaidDeal();
        var id = await OpenManualAsync(deal);
        var result = await Tracking().UpdateAsync(id, Out(), new MemoryStream(Png), "goods.png", Png.Length);

        Assert.Equal("OutForDelivery", result.Status);
        Assert.Equal("Ahmed Ali", result.DriverName);
        Assert.Equal(2, result.Timeline.Count);
        Assert.True(result.Timeline.Single(t => t.Status == "OutForDelivery").HasPhoto);
        Assert.Single(_storage.Files);
    }

    [Fact]
    public async Task Photo_WithFakeContent_IsRejected()
    {
        var deal = PaidDeal();
        var id = await OpenManualAsync(deal);
        var ex = await Assert.ThrowsAsync<ValidationException>(() =>
            Tracking().UpdateAsync(id, Out(), new MemoryStream([0x4D, 0x5A, 0x90, 0, 1, 2, 3, 4]), "goods.png", 8));
        Assert.Contains(ErrorCodes.ReceiptFileType, ex.ErrorCodes.Values.SelectMany(v => v));
        Assert.Empty(_storage.Files);
    }

    [Fact]
    public async Task Update_InvalidTransition_Returns409()
    {
        var deal = PaidDeal();
        var id = await OpenManualAsync(deal);
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            Tracking().UpdateAsync(id, new ShipmentUpdateRequest("Delivered"), null, null, 0));
        Assert.Equal(ErrorCodes.ShipmentTransitionInvalid, ex.GetCode());
    }

    [Fact]
    public async Task Update_ByBuyer_IsForbidden()
    {
        var deal = PaidDeal();
        var id = await OpenManualAsync(deal);
        ActAsBuyer();
        await Assert.ThrowsAsync<ForbiddenException>(() => Tracking().UpdateAsync(id, Out(), null, null, 0));
    }

    [Theory]
    [InlineData("http://www.google.com/maps/xyz", ErrorCodes.ShipmentLinkInvalid)]
    [InlineData("https://evil.example.com/track", ErrorCodes.ShipmentLinkDomain)]
    [InlineData("https://www.google.com.evil.com/x", ErrorCodes.ShipmentLinkDomain)]
    [InlineData("javascript:alert(1)", ErrorCodes.ShipmentLinkInvalid)]
    [InlineData("https://user:pw@www.google.com/x", ErrorCodes.ShipmentLinkInvalid)]
    public async Task LiveLink_RejectsBadSchemeAndDomain(string link, string code)
    {
        var deal = PaidDeal();
        var id = await OpenManualAsync(deal);
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Tracking().UpdateAsync(id, Out(link), null, null, 0));
        Assert.Contains(code, ex.ErrorCodes.Values.SelectMany(v => v));
    }

    [Fact]
    public async Task LiveLink_AllowedDomain_SwitchesSourceToLiveLink()
    {
        var deal = PaidDeal();
        var id = await OpenManualAsync(deal);
        var result = await Tracking().UpdateAsync(id, Out("https://www.google.com/maps/place/x"), null, null, 0);
        Assert.Equal("LiveLink", result.Source);
        Assert.Equal("https://www.google.com/maps/place/x", result.LiveLocationUrl);
    }

    // ----- shipment Delivered is NOT deal Delivered -----------------------------------------------------

    [Fact]
    public async Task ShipmentDelivered_DoesNotCompleteTheDeal_AndAsksBuyerToConfirm()
    {
        var deal = PaidDeal();
        var id = await OpenManualAsync(deal);
        await Tracking().UpdateAsync(id, Out(), null, null, 0);
        _sent.Clear();
        await Tracking().UpdateAsync(id, new ShipmentUpdateRequest("Delivered"), null, null, 0);

        Assert.Equal(OrderStatus.DepositPaid, Reload(deal.Id).Status);
        Assert.Contains(_sent, t => t.Key == "notif.shipmentDelivered");

        ActAsBuyer();
        var view = await Tracking().GetForDealAsync(deal.Id);
        Assert.True(view.Shipments.Single().CanConfirmReceipt);

        // The buyer's own confirmation is what moves the deal.
        await DealService().MarkDeliveredAsync(deal.Id);
        Assert.Equal(OrderStatus.Delivered, Reload(deal.Id).Status);
    }

    // ----- visibility -----------------------------------------------------------------------------------

    [Fact]
    public async Task DriverDetails_VisibleToConfirmedParties_NotToOutsiders()
    {
        var deal = PaidDeal();
        var id = await OpenManualAsync(deal);
        await Tracking().UpdateAsync(id, Out("https://wa.me/201001234567"), null, null, 0);

        ActAsBuyer();
        var buyerView = (await Tracking().GetForDealAsync(deal.Id)).Shipments.Single();
        Assert.True(buyerView.DriverDetailsVisible);
        Assert.Equal("ABC 1234", buyerView.VehiclePlate);
        Assert.NotNull(buyerView.LiveLocationUrl);

        ActAsOutsider();
        await Assert.ThrowsAsync<NotFoundException>(() => Tracking().GetForDealAsync(deal.Id));
        await Assert.ThrowsAsync<NotFoundException>(() => Tracking().GetPhotoAsync(id, Guid.NewGuid()));
    }

    [Fact]
    public async Task DriverDetails_HiddenFromBuyer_WhenDealIsNotConfirmed()
    {
        // A shipment on a deal whose PO confirmation is gone (e.g. cancelled): the buyer must not see driver data.
        var deal = NewDeal(OrderStatus.Cancelled, poConfirmed: true);
        Db.Shipments.Add(new Shipment
        {
            Id = Guid.NewGuid(), ShipmentNumber = "SHIP-X", DealId = deal.Id, PickupAddress = "", DeliveryAddress = "",
            DriverName = "Hidden Driver", DriverPhone = "+201000000000", VehiclePlate = "XYZ", LiveLocationUrl = "https://wa.me/1",
        });
        Db.SaveChanges();

        ActAsBuyer();
        var buyer = (await Tracking().GetForDealAsync(deal.Id)).Shipments.Single();
        Assert.False(buyer.DriverDetailsVisible);
        Assert.Null(buyer.DriverName);
        Assert.Null(buyer.DriverPhone);
        Assert.Null(buyer.VehiclePlate);
        Assert.Null(buyer.LiveLocationUrl);

        ActAsSupplier();
        Assert.Equal("Hidden Driver", (await Tracking().GetForDealAsync(deal.Id)).Shipments.Single().DriverName);
    }

    [Fact]
    public async Task LegacyShipment_ShowsItsOldJsonLogAsTimeline()
    {
        var deal = PaidDeal();
        var json = JsonSerializer.Serialize(new[] { new { Status = "PickedUp", Location = (string?)null, Description = "picked", TimestampUtc = Clock.UtcNow, UpdatedBy = "admin" } });
        Db.Shipments.Add(new Shipment
        {
            Id = Guid.NewGuid(), ShipmentNumber = "SHIP-OLD", DealId = deal.Id, PickupAddress = "", DeliveryAddress = "",
            Status = ShipmentStatus.PickedUp, TrackingStatus = ShipmentTrackingStatus.InTransit, TrackingEventsJson = json,
        });
        Db.SaveChanges();

        ActAsSupplier();
        var item = Assert.Single((await Tracking().GetForDealAsync(deal.Id)).Shipments.Single().Timeline);
        Assert.Equal("InTransit", item.Status);
    }

    // ----- partner webhook ------------------------------------------------------------------------------

    private async Task<(Deal deal, Guid id)> PartnerShipmentAsync()
    {
        var deal = PaidDeal();
        Db.Shipments.Add(new Shipment
        {
            Id = Guid.NewGuid(), ShipmentNumber = "SHIP-P", DealId = deal.Id, PickupAddress = "", DeliveryAddress = "",
            Source = ShipmentSource.Partner, ProviderCode = "fakep", ExternalTrackingNumber = "TN-1",
        });
        await Db.SaveChangesAsync();
        Db.ChangeTracker.Clear();
        return (deal, Db.Shipments.Single().Id);
    }

    private static (Dictionary<string, string> Headers, byte[] Body) Signed(string eventId, string status, string tracking = "TN-1", string? secret = null)
    {
        var body = Encoding.UTF8.GetBytes($"{{\"id\":\"{eventId}\",\"tn\":\"{tracking}\",\"st\":\"{status}\"}}");
        var sig = Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret ?? Secret), body));
        return (new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) { ["X-Signature"] = sig }, body);
    }

    [Fact]
    public async Task Webhook_AppliesEvent_AndRepeatedDeliveryIsIdempotent()
    {
        var (deal, id) = await PartnerShipmentAsync();
        var (headers, body) = Signed("evt-1", "moving");

        var first = await Tracking().HandleWebhookAsync("fakep", headers, body);
        var second = await Tracking().HandleWebhookAsync("fakep", headers, body);

        Assert.Equal(1, first.Applied);
        Assert.Equal(0, second.Applied);
        Assert.Equal(1, second.Duplicates);
        Db.ChangeTracker.Clear();
        Assert.Equal(1, Db.ShipmentEvents.Count(e => e.ShipmentId == id && e.ExternalEventId == "evt-1"));
        Assert.Equal(ShipmentTrackingStatus.InTransit, Db.Shipments.Single().TrackingStatus);
        Assert.Equal(1, _sent.Count(t => t.Key == "notif.shipmentStatus")); // one notification, not two
        Assert.NotNull(Db.ShipmentEvents.Single(e => e.ExternalEventId == "evt-1").RawPayload);
    }

    [Fact]
    public async Task Webhook_BadSignature_IsRejected_AndNothingStored()
    {
        await PartnerShipmentAsync();
        var (headers, body) = Signed("evt-2", "moving", secret: "wrong");
        var ex = await Assert.ThrowsAsync<UnauthorizedException>(() => Tracking().HandleWebhookAsync("fakep", headers, body));
        Assert.Equal(ErrorCodes.ShipmentSignatureInvalid, ex.GetCode());
        Assert.Empty(Db.ShipmentEvents);

        // missing signature header
        await Assert.ThrowsAsync<UnauthorizedException>(() =>
            Tracking().HandleWebhookAsync("fakep", new Dictionary<string, string>(), body));
    }

    [Fact]
    public async Task Webhook_UnknownOrDisabledProvider_IsNotFound()
    {
        var (headers, body) = Signed("evt-3", "moving");
        await Assert.ThrowsAsync<NotFoundException>(() => Tracking().HandleWebhookAsync("bosta", headers, body));
        await Assert.ThrowsAsync<NotFoundException>(() => Tracking().HandleWebhookAsync("nope", headers, body));
    }

    [Fact]
    public async Task Webhook_UnknownStatusOrOutOfOrder_KeepsEventButNotStatus()
    {
        var (_, id) = await PartnerShipmentAsync();
        var (h1, b1) = Signed("evt-a", "mystery-code");
        await Tracking().HandleWebhookAsync("fakep", h1, b1);
        Db.ChangeTracker.Clear();
        Assert.Equal(ShipmentTrackingStatus.Preparing, Db.Shipments.Single().TrackingStatus);
        Assert.Single(Db.ShipmentEvents.Where(e => e.ShipmentId == id));

        // Delivered, then a late "moving" arrives: recorded, status stays Delivered.
        var (h2, b2) = Signed("evt-b", "moving");
        await Tracking().HandleWebhookAsync("fakep", h2, b2);
        var (h3, b3) = Signed("evt-c", "done");
        await Tracking().HandleWebhookAsync("fakep", h3, b3);
        var (h4, b4) = Signed("evt-d", "moving");
        await Tracking().HandleWebhookAsync("fakep", h4, b4);
        Db.ChangeTracker.Clear();
        Assert.Equal(ShipmentTrackingStatus.Delivered, Db.Shipments.Single().TrackingStatus);
    }

    [Fact]
    public async Task Webhook_PartnerDelivered_DoesNotCompleteTheDeal()
    {
        var (deal, _) = await PartnerShipmentAsync();
        var (h, b) = Signed("evt-z", "moving");
        await Tracking().HandleWebhookAsync("fakep", h, b);
        var (h2, b2) = Signed("evt-y", "done");
        await Tracking().HandleWebhookAsync("fakep", h2, b2);
        Assert.Equal(OrderStatus.DepositPaid, Reload(deal.Id).Status);
    }

    [Fact]
    public async Task Poll_AppliesPartnerStatus_Once()
    {
        await PartnerShipmentAsync();
        Assert.Equal(1, await Tracking().PollPartnerShipmentsAsync(10));
        Assert.Equal(0, await Tracking().PollPartnerShipmentsAsync(10)); // same status = duplicate
        Db.ChangeTracker.Clear();
        Assert.Equal(ShipmentTrackingStatus.InTransit, Db.Shipments.Single().TrackingStatus);
    }

    [Fact]
    public async Task Manual_And_StubProviders_FailClosed()
    {
        Assert.False(new BostaProvider().VerifyWebhook(new Dictionary<string, string>(), []));
        Assert.False(new TrellaProvider().VerifyWebhook(new Dictionary<string, string>(), []));
        Assert.False(new ManualProvider().VerifyWebhook(new Dictionary<string, string>(), []));
        await Assert.ThrowsAsync<NotSupportedException>(() => new BostaProvider().CreateShipmentAsync(new ProviderShipmentRequest(Guid.NewGuid(), "S", Guid.NewGuid())));
    }

    // ----- ETA alert ------------------------------------------------------------------------------------

    [Fact]
    public async Task EtaOverdueWithNoUpdate_AlertsAdminsOnce()
    {
        var admin = new User { Id = Guid.NewGuid(), Email = "admin@test.local", FullName = "Admin", IsSystemAdmin = true };
        Db.Users.Add(admin);
        var deal = PaidDeal();
        Db.Shipments.Add(new Shipment
        {
            Id = Guid.NewGuid(), ShipmentNumber = "SHIP-ETA", DealId = deal.Id, PickupAddress = "", DeliveryAddress = "",
            TrackingStatus = ShipmentTrackingStatus.InTransit, Eta = Clock.UtcNow.AddHours(-3), LastUpdateAt = Clock.UtcNow.AddHours(-10),
        });
        // fresh update after the ETA: not alerted
        Db.Shipments.Add(new Shipment
        {
            Id = Guid.NewGuid(), ShipmentNumber = "SHIP-ETA2", DealId = deal.Id, PickupAddress = "", DeliveryAddress = "",
            TrackingStatus = ShipmentTrackingStatus.InTransit, Eta = Clock.UtcNow.AddHours(-3), LastUpdateAt = Clock.UtcNow.AddHours(-1),
        });
        // future ETA: not alerted
        Db.Shipments.Add(new Shipment
        {
            Id = Guid.NewGuid(), ShipmentNumber = "SHIP-ETA3", DealId = deal.Id, PickupAddress = "", DeliveryAddress = "",
            TrackingStatus = ShipmentTrackingStatus.InTransit, Eta = Clock.UtcNow.AddHours(3), LastUpdateAt = Clock.UtcNow,
        });
        await Db.SaveChangesAsync();

        Assert.Equal(1, await Tracking().AlertOverdueEtasAsync(10));
        Assert.Equal(0, await Tracking().AlertOverdueEtasAsync(10));
        Assert.Contains(_sent, t => t.Key == "notif.shipmentEtaOverdue");
    }

    // ----- doubles --------------------------------------------------------------------------------------

    private sealed class FakeProvider : IShipmentTrackingProvider
    {
        public string Code => "fakep";
        public Task<ProviderShipmentResult> CreateShipmentAsync(ProviderShipmentRequest request, CancellationToken cancellationToken = default) =>
            Task.FromResult(new ProviderShipmentResult("TN-NEW"));
        public Task<ProviderStatusResult> GetStatusAsync(string externalTrackingNumber, CancellationToken cancellationToken = default) =>
            Task.FromResult(new ProviderStatusResult("moving", null));
        public ShipmentTrackingStatus? MapStatus(string rawStatus) => rawStatus switch
        {
            "moving" => ShipmentTrackingStatus.InTransit,
            "done" => ShipmentTrackingStatus.Delivered,
            _ => null,
        };
        public bool VerifyWebhook(IReadOnlyDictionary<string, string> headers, byte[] body)
        {
            if (!headers.TryGetValue("X-Signature", out var sig)) return false;
            var expected = Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(Secret), body));
            return string.Equals(sig, expected, StringComparison.OrdinalIgnoreCase);
        }
        public IReadOnlyList<ProviderEventData> ParseWebhook(byte[] body)
        {
            using var doc = JsonDocument.Parse(body);
            var r = doc.RootElement;
            return [new ProviderEventData(r.GetProperty("tn").GetString()!, r.GetProperty("st").GetString()!, r.GetProperty("id").GetString(), null)];
        }
    }

    private sealed class FakeRegistry : IShipmentProviderRegistry
    {
        private readonly IShipmentTrackingProvider[] _enabled = [new ManualProvider(), new FakeProvider()];
        public IShipmentTrackingProvider? Find(string providerCode) =>
            _enabled.FirstOrDefault(p => p.Code.Equals(providerCode, StringComparison.OrdinalIgnoreCase));
        public IReadOnlyList<IShipmentTrackingProvider> Enabled() => _enabled;
    }

    public class Recorder : DispatchProxy
    {
        public List<LocalizedText> Sent { get; set; } = [];

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
        {
            if (args is not null)
            {
                foreach (var a in args)
                    if (a is LocalizedText t) Sent.Add(t);
            }
            return targetMethod!.ReturnType == typeof(Task) ? Task.CompletedTask : null;
        }
    }

    private sealed class MemStorage : IFileStorageService
    {
        public Dictionary<string, byte[]> Files { get; } = [];

        public async Task<string> StoreAsync(Guid companyId, string documentType, string extension, Stream content, CancellationToken cancellationToken = default)
        {
            using var ms = new MemoryStream();
            await content.CopyToAsync(ms, cancellationToken);
            var key = $"{documentType}/{Guid.NewGuid():N}{extension}";
            Files[key] = ms.ToArray();
            return key;
        }

        public Task<bool> ExistsAsync(string storageKey, CancellationToken cancellationToken = default) => Task.FromResult(Files.ContainsKey(storageKey));

        public Task<Stream> RetrieveAsync(string storageKey, CancellationToken cancellationToken = default) =>
            Files.TryGetValue(storageKey, out var b) ? Task.FromResult<Stream>(new MemoryStream(b)) : throw new FileNotFoundException();

        public Task DeleteAsync(string storageKey, CancellationToken cancellationToken = default)
        {
            Files.Remove(storageKey);
            return Task.CompletedTask;
        }
    }
}
