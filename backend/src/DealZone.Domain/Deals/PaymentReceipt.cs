using DealZone.Domain.Common;

namespace DealZone.Domain.Deals;

/// <summary>Which payment of the order a receipt is for.</summary>
public enum ReceiptKind
{
    Deposit = 1,
    Balance = 2
}

/// <summary>Supplier's answer to an uploaded receipt.</summary>
public enum ReceiptStatus
{
    Pending = 1,
    Confirmed = 2,
    NotReceived = 3
}

/// <summary>
/// How the buyer says they paid. Information only: DealZone never processes, holds or refunds money.
/// New methods can be added without a migration (stored as int).
/// </summary>
public enum PaymentMethod
{
    InstaPay = 1,
    BankTransfer = 2,
    Cheque = 3,
    Cash = 4,
    Other = 99
}

/// <summary>
/// A payment receipt the buyer uploads (deposit after the PO is confirmed, balance after delivery).
/// The supplier confirms it ("received") or marks it "not received" with a reason.
/// No card or account numbers are stored: only the amount, the method and the transfer reference.
/// </summary>
public class PaymentReceipt : BaseEntity
{
    public Guid DealId { get; set; }
    public Deal? Deal { get; set; }

    public ReceiptKind Kind { get; set; }
    public ReceiptStatus Status { get; set; } = ReceiptStatus.Pending;

    /// <summary>Amount the buyer says they paid.</summary>
    public decimal Amount { get; set; }

    /// <summary>Amount computed from the PO when the receipt was uploaded (deposit % or balance).</summary>
    public decimal ExpectedAmount { get; set; }
    public string Currency { get; set; } = "EGP";

    public PaymentMethod Method { get; set; }

    /// <summary>Transfer / transaction reference as shown on the receipt (not a card or account number).</summary>
    public string? TransactionReference { get; set; }

    // File (stored outside the web root; served only after a permission check)
    public string StorageKey { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }

    public Guid UploadedByUserId { get; set; }
    public DateTimeOffset UploadedAtUtc { get; set; }

    public Guid? ReviewedByUserId { get; set; }
    public DateTimeOffset? ReviewedAtUtc { get; set; }

    /// <summary>Supplier's reason when the money did not arrive.</summary>
    public string? NotReceivedReason { get; set; }
}
