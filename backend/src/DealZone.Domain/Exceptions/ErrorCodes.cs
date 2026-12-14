namespace DealZone.Domain.Exceptions;

/// <summary>
/// Stable, language-neutral error codes returned in ProblemDetails as <c>code</c> (and <c>errorCodes</c>
/// for validation). The frontend translates them through its i18n files (the code is the i18n key),
/// so API errors show in Arabic or English. The English message stays as a fallback.
/// </summary>
public static class ErrorCodes
{
    public const string DataKey = "dz.code";

    public const string VerificationFileMissing = "verification.fileMissing";
    public const string VerificationDocumentsRequired = "verification.documentsRequired";
    public const string VerificationDocumentFileMissing = "verification.documentFileMissing";

    /// <summary>The caller's company is not verified/approved yet, so commercial actions are closed (browse mode).</summary>
    public const string CompanyNotApproved = "company.notApproved";

    public const string PhoneRequired = "phone.required";
    public const string PhoneInvalid = "phone.invalid";

    public const string NegotiationNoteTooLong = "negotiation.note.tooLong";
    public const string NegotiationNoteContact = "negotiation.note.contact";

    public const string FeatureDisabled = "feature.disabled";
    /// <summary>P2 D-04: an old shipping write endpoint was closed in favour of shipment tracking.</summary>
    public const string ShippingEndpointMoved = "shipping.endpointMoved";

    /// <summary>The buyer must give the exact delivery address when confirming an RFQ deal that has none.</summary>
    public const string DealDeliveryAddressRequired = "deal.deliveryAddress.required";

    public const string RfqSpecRequired = "rfq.spec.required";
    public const string RfqSpecInvalid = "rfq.spec.invalid";

    public const string GovernorateInvalid = "governorate.invalid";

    /// <summary>Phase 3.5: the chosen sector is not a sector (root category) of the sector table.</summary>
    public const string SectorInvalid = "sector.invalid";

    /// <summary>The sector is closed: no NEW deal (accepting an offer or a negotiation) can start. Existing deals are never blocked.</summary>
    public const string SectorClosed = "sector.closed";

    /// <summary>A product or RFQ item uses a category outside the sector the company chose at onboarding.</summary>
    public const string CategoryOutsideCompanySector = "category.outsideCompanySector";

    /// <summary>Round two D: a category or sector referenced by RFQs, products, offers or companies cannot be deleted, only archived.</summary>
    public const string CategoryInUse = "category.inUse";
    public const string CategoryHasChildren = "category.hasChildren";
    public const string CategoryParentArchived = "category.parentArchived";
    /// <summary>An open sector must be closed before it is archived (its waiting demand would be hidden otherwise).</summary>
    public const string SectorCloseBeforeArchive = "sector.closeBeforeArchive";

    public const string QuoteDepositInvalid = "quote.deposit.invalid";
    public const string QuoteBalanceInvalid = "quote.balance.invalid";
    public const string QuoteDeliveryScopeRequired = "quote.deliveryScope.required";
    public const string QuoteDeliveryGovernoratesRequired = "quote.deliveryGovernorates.required";
    public const string QuoteDeliveryCostInvalid = "quote.deliveryCost.invalid";
    public const string QuotePriceDecimals = "quote.price.decimals";

    public const string VerificationTaxCardRequired = "verification.taxCardRequired";
    /// <summary>P2 A-11: a buyer submitted with neither the commercial register nor the tax card.</summary>
    public const string VerificationDocumentRequired = "verification.documentRequired";
    /// <summary>P2 A-11: a supplier without both base documents is approved by a field visit, not on documents.</summary>
    public const string VerificationFieldVisitRequired = "verification.fieldVisitRequired";
    /// <summary>Verification was opened before the company's basic information was completed.</summary>
    public const string CompanyProfileRequired = "company.profileRequired";
    public const string VerificationMethodInvalid = "verification.methodInvalid";
    public const string VerificationTrackInvalid = "verification.trackInvalid";
    public const string VerificationNothingToDecide = "verification.nothingToDecide";
    public const string FieldVisitSupplierOnly = "fieldVisit.supplierOnly";
    public const string FieldVisitIncomplete = "fieldVisit.incomplete";
    public const string FieldVisitOwnerIdNoData = "fieldVisit.ownerIdNoData";
    public const string FieldVisitGpsInvalid = "fieldVisit.gpsInvalid";
    public const string FieldVisitPhotoRequired = "fieldVisit.photoRequired";
    public const string FieldVisitPhotoType = "fieldVisit.photoType";
    public const string FieldVisitYearsInvalid = "fieldVisit.yearsInvalid";
    public const string FieldVisitReferencesRequired = "fieldVisit.referencesRequired";
    public const string FieldVisitInvoicesAnswer = "fieldVisit.invoicesAnswer";
    public const string FieldVisitPointInvalid = "fieldVisit.pointInvalid";
    public const string ProfileEstablishedYearInvalid = "profile.establishedYearInvalid";

    public const string DirectOrderNotAwaitingSupplier = "directOrder.notAwaitingSupplier";
    public const string DirectOrderNotAwaitingBuyer = "directOrder.notAwaitingBuyer";
    public const string DirectOrderNotDirect = "directOrder.notDirect";
    public const string DirectOrderPriceInvalid = "directOrder.priceInvalid";
    public const string DirectOrderReasonRequired = "directOrder.reasonRequired";

    public const string ReceiptFileRequired = "receipt.fileRequired";
    public const string ReceiptFileTooLarge = "receipt.fileTooLarge";
    public const string ReceiptFileType = "receipt.fileType";
    public const string PhotoFileRequired = "photo.fileRequired";
    public const string PhotoFileTooLarge = "photo.fileTooLarge";
    public const string PhotoFileType = "photo.fileType";
    public const string PhotoInvalidImage = "photo.invalidImage";
    public const string PhotoLimit = "photo.limit";
    public const string PhotoNotAllowedNow = "photo.notAllowedNow";
    public const string PhotoProductImagesInvalid = "photo.productImagesInvalid";

    public const string ReceiptAmountInvalid = "receipt.amountInvalid";
    public const string ReceiptMethodInvalid = "receipt.methodInvalid";
    public const string ReceiptReferenceInvalid = "receipt.referenceInvalid";
    public const string ReceiptReasonRequired = "receipt.reasonRequired";
    public const string ReceiptNotAllowedNow = "receipt.notAllowedNow";
    public const string ReceiptPendingExists = "receipt.pendingExists";
    public const string ReceiptAlreadyReviewed = "receipt.alreadyReviewed";
    public const string ReceiptBalanceRequired = "receipt.balanceRequired";

    public const string CommissionRateInvalid = "commission.rateInvalid";
    public const string CommissionAmountInvalid = "commission.amountInvalid";
    public const string CommissionMinGreaterThanMax = "commission.minGreaterThanMax";
    public const string CommissionFreeDealsInvalid = "commission.freeDealsInvalid";

    public const string DisputeNotAllowedNow = "dispute.notAllowedNow";
    public const string DisputeAlreadyOpen = "dispute.alreadyOpen";
    public const string DisputeClosed = "dispute.closed";
    public const string DisputeEvidenceEmpty = "dispute.evidenceEmpty";
    public const string DisputeEvidenceLimit = "dispute.evidenceLimit";
    public const string DisputeEvidenceNoteInvalid = "dispute.evidenceNoteInvalid";
    public const string DisputeResponseInvalid = "dispute.responseInvalid";
    public const string DisputeAlreadyResponded = "dispute.alreadyResponded";
    public const string DisputeOwnDispute = "dispute.ownDispute";
    public const string DisputeTargetInvalid = "dispute.targetInvalid";
    public const string DisputeOutcomeInvalid = "dispute.outcomeInvalid";
    public const string DisputeNotesRequired = "dispute.notesRequired";
    public const string DisputeDescriptionInvalid = "dispute.descriptionInvalid";

    public const string ShipmentDealNotReady = "shipment.dealNotReady";
    public const string ShipmentAlreadyActive = "shipment.alreadyActive";
    public const string ShipmentTransitionInvalid = "shipment.transitionInvalid";
    public const string ShipmentStatusInvalid = "shipment.statusInvalid";
    public const string ShipmentDriverRequired = "shipment.driverRequired";
    public const string ShipmentDriverInvalid = "shipment.driverInvalid";
    public const string ShipmentEtaInvalid = "shipment.etaInvalid";
    public const string ShipmentLinkInvalid = "shipment.linkInvalid";
    public const string ShipmentLinkDomain = "shipment.linkDomain";
    public const string ShipmentNoteInvalid = "shipment.noteInvalid";
    public const string ShipmentProviderUnavailable = "shipment.providerUnavailable";
    public const string ShipmentSignatureInvalid = "shipment.signatureInvalid";

    // P2 T-07 (phase 1): errors people actually hit when registering, posting RFQs, quoting and ordering.
    public const string OfferValidityPast = "offer.validity.past";
    public const string OfferRevisionNotLower = "offer.revision.notLower";
    public const string OfferItemsRequired = "offer.items.required";
    public const string OfferItemsIncomplete = "offer.items.incomplete";
    /// <summary>Offered quantity is above what the buyer asked for (partial offers are fine, more is not).</summary>
    public const string OfferQuantityTooHigh = "offer.quantity.tooHigh";
    /// <summary>"I have an alternative" without valid changed spec values.</summary>
    public const string OfferAlternativeInvalid = "offer.alternative.invalid";
    public const string RfqClosingDatePast = "rfq.closingDate.past";
    public const string RfqDeliveryBeforeClosing = "rfq.deliveryDate.beforeClosing";
    public const string RfqItemsRequired = "rfq.items.required";
    public const string RfqSectorStillClosed = "rfq.sector.stillClosed";
    public const string RfqNotWaiting = "rfq.notWaiting";
    public const string RfqTargetOwn = "rfq.target.own";
    public const string RfqTargetNotSupplier = "rfq.target.notSupplier";
    public const string RfqTargetNotVerified = "rfq.target.notVerified";
    public const string NegotiationQuantityInvalid = "negotiation.quantity.invalid";
    public const string NegotiationPriceInvalid = "negotiation.price.invalid";
    public const string NegotiationNotNegotiable = "negotiation.notNegotiable";
    public const string PurchaseQuantityInvalid = "purchase.quantity.invalid";
    public const string PurchaseBelowMoq = "purchase.belowMoq";
    public const string PurchaseNegotiationOnly = "purchase.negotiationOnly";
    public const string AuthCodeInvalid = "auth.code.invalid";
    public const string AuthCodeLocked = "auth.code.locked";
    public const string AuthCodeExpired = "auth.code.expired";
    public const string AuthLinkExpired = "auth.link.expired";
    public const string AuthLinkInvalid = "auth.link.invalid";
    public const string AuthCodeWait = "auth.code.wait";
    public const string AuthCodeLimit = "auth.code.limit";
    public const string AuthResetInvalid = "auth.reset.invalid";

    /// <summary>Attaches a code to any exception; the global handler copies it to the response.</summary>
    public static TException WithCode<TException>(this TException exception, string code) where TException : Exception
    {
        exception.Data[DataKey] = code;
        return exception;
    }

    public static string? GetCode(this Exception exception) => exception.Data[DataKey] as string;
}
