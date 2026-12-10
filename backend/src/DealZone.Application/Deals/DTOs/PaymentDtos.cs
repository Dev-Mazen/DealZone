namespace DealZone.Application.Deals.DTOs;

/// <summary>
/// Payment information for one order: amounts computed from the PO, the InstaPay helper limits,
/// the receipts and what the caller may do now. Information only: the platform never holds money.
/// </summary>
public record OrderPaymentsResponse(
    Guid DealId,
    string DealNumber,
    string Status,
    decimal Total,
    string Currency,
    decimal DepositPercent,
    decimal ExpectedDeposit,
    decimal ExpectedBalance,
    decimal InstaPayPerTransactionLimit,
    decimal InstaPayDailyLimit,
    long MaxReceiptSizeBytes,
    string? NextReceiptKind,
    bool CanUploadReceipt,
    bool CanReviewReceipt,
    IReadOnlyList<PaymentReceiptResponse> Receipts,
    int? BalanceDueDays = null);

public record PaymentReceiptResponse(
    Guid Id,
    string Kind,
    string Status,
    decimal Amount,
    decimal ExpectedAmount,
    string Currency,
    string Method,
    string? TransactionReference,
    string FileName,
    string ContentType,
    long SizeBytes,
    DateTimeOffset UploadedAtUtc,
    DateTimeOffset? ReviewedAtUtc,
    string? NotReceivedReason);

/// <summary>Fields sent with the receipt file (multipart form).</summary>
public record UploadPaymentReceiptRequest(
    string Kind,
    decimal Amount,
    string Method,
    string? TransactionReference);

public record ReceiptNotReceivedRequest(string Reason);

/// <summary>A stored receipt file, returned only after the permission check.</summary>
public record ReceiptFileResult(Stream Content, string ContentType, string FileName);
