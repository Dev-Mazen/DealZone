using DealZone.Application.Deals.DTOs;

namespace DealZone.Application.Common.Interfaces;

/// <summary>
/// Deposit and balance receipts of an order. The buyer uploads, the supplier confirms or marks "not received".
/// Confirming the deposit moves the order to DepositPaid; confirming the balance moves it to Completed.
/// </summary>
public interface IPaymentReceiptService
{
    Task<OrderPaymentsResponse> GetPaymentsAsync(Guid dealId, CancellationToken cancellationToken = default);

    Task<OrderPaymentsResponse> UploadReceiptAsync(
        Guid dealId,
        UploadPaymentReceiptRequest request,
        Stream content,
        string fileName,
        long length,
        CancellationToken cancellationToken = default);

    Task<OrderPaymentsResponse> ConfirmReceiptAsync(Guid dealId, Guid receiptId, CancellationToken cancellationToken = default);

    Task<OrderPaymentsResponse> MarkNotReceivedAsync(
        Guid dealId,
        Guid receiptId,
        ReceiptNotReceivedRequest request,
        CancellationToken cancellationToken = default);

    Task<ReceiptFileResult> GetReceiptFileAsync(Guid dealId, Guid receiptId, CancellationToken cancellationToken = default);
}
