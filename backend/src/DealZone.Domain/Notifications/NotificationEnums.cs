namespace DealZone.Domain.Notifications;

public enum NotificationType
{
    System = 0,
    CompanyVerificationSubmitted = 1,
    CompanyVerificationApproved = 2,
    CompanyVerificationRejected = 3,
    CompanyVerificationChangesRequested = 4,

    RfqPublished = 10,
    OfferSubmitted = 11,
    OfferAccepted = 12,
    OfferRejected = 13,
    OfferRevisionSubmitted = 14,
    RfqClosed = 15,
    RfqCancelled = 16,
    OfferWithdrawn = 17,
    OfferExpired = 18,
    RfqReceived = 19,

    DealCreated = 20,
    DealConfirmationReceived = 21,
    DealConfirmed = 22,
    DealStarted = 23,
    DealCompleted = 24,
    DealCancellationRequested = 25,
    DealCancelled = 26,
    DealDisputeOpened = 27,
    DealDisputeResolved = 28,
    DealStatusChanged = 29,
    PaymentReceiptUploaded = 33,
    PaymentReceiptNotReceived = 34,

    ShipmentCreated = 30,
    ShipmentTrackingUpdated = 31,
    ShipmentStatusChanged = 32,

    ReviewReceived = 40,

    /// <summary>A closed sector the company waited for has opened (sent only to consenting companies).</summary>
    SectorOpened = 50
}

