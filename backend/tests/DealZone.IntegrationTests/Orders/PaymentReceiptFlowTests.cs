using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Deals.DTOs;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Privacy;
using Microsoft.Extensions.Logging.Abstractions;
using MsOptions = Microsoft.Extensions.Options.Options;

namespace DealZone.IntegrationTests.Orders;

/// <summary>Deposit / balance receipts: who may upload and answer, file checks, amounts from the PO, status moves.</summary>
public class PaymentReceiptFlowTests : OrderFlowTestBase
{
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4];
    private static readonly byte[] Jpg = [0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3, 4];
    private static readonly byte[] Pdf = "%PDF-1.7\n"u8.ToArray();
    private static readonly byte[] Exe = [0x4D, 0x5A, 0x90, 0x00, 1, 2, 3, 4];

    private readonly InMemoryFileStorage _storage = new();

    private PaymentReceiptService Receipts(PaymentSettings? settings = null) => new(
        Db, User, _storage, TestServiceKit.NoOp<INotificationService>(), Clock,
        MsOptions.Create(settings ?? new PaymentSettings()), new UploadValidator(MsOptions.Create(new UploadSettings())), NullLogger<PaymentReceiptService>.Instance);

    private Task<OrderPaymentsResponse> Upload(Guid dealId, string kind = "Deposit", decimal amount = 30_000m,
        byte[]? bytes = null, string fileName = "receipt.png", string method = "InstaPay", string? reference = "TX-123",
        PaymentSettings? settings = null, long? length = null)
    {
        bytes ??= Png;
        return Receipts(settings).UploadReceiptAsync(dealId, new UploadPaymentReceiptRequest(kind, amount, method, reference),
            new MemoryStream(bytes), fileName, length ?? bytes.Length);
    }

    [Fact]
    public async Task DepositUpload_BeforeBothConfirmPo_Returns409()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: false);
        ActAsBuyer();
        var ex = await Assert.ThrowsAsync<ConflictException>(() => Upload(deal.Id));
        Assert.Equal(ErrorCodes.ReceiptNotAllowedNow, ex.GetCode());
    }

    [Fact]
    public async Task Deposit_UploadThenSupplierConfirms_MovesToDepositPaid_AmountsFromPo()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true, price: 100_000m);
        ActAsBuyer();
        var afterUpload = await Upload(deal.Id);
        Assert.Equal(30m, afterUpload.DepositPercent);
        Assert.Equal(30_000m, afterUpload.ExpectedDeposit);
        Assert.Equal(70_000m, afterUpload.ExpectedBalance);
        Assert.False(afterUpload.CanUploadReceipt); // one pending receipt at a time
        var receipt = Assert.Single(afterUpload.Receipts);
        Assert.Equal("Pending", receipt.Status);
        Assert.Equal("image/png", receipt.ContentType);

        ActAsSupplier();
        var supplierView = await Receipts().GetPaymentsAsync(deal.Id);
        Assert.True(supplierView.CanReviewReceipt);
        var confirmed = await Receipts().ConfirmReceiptAsync(deal.Id, receipt.Id);

        Assert.Equal("DepositPaid", confirmed.Status);
        Assert.Equal(OrderStatus.DepositPaid, Reload(deal.Id).Status);
        Assert.Contains(Db.OrderStatusHistory.Where(h => h.DealId == deal.Id), h => h.Note == "deposit.confirmed" && h.Actor == OrderActor.Supplier);
    }

    [Fact]
    public async Task SecondUpload_WhilePending_Returns409()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        ActAsBuyer();
        await Upload(deal.Id);
        var ex = await Assert.ThrowsAsync<ConflictException>(() => Upload(deal.Id));
        Assert.Equal(ErrorCodes.ReceiptPendingExists, ex.GetCode());
    }

    [Fact]
    public async Task NotReceived_RequiresReason_KeepsStatus_BuyerCanUploadAgain()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        ActAsBuyer();
        var receiptId = (await Upload(deal.Id)).Receipts[0].Id;

        ActAsSupplier();
        var noReason = await Assert.ThrowsAsync<ValidationException>(() => Receipts().MarkNotReceivedAsync(deal.Id, receiptId, new ReceiptNotReceivedRequest(" ")));
        Assert.Contains(ErrorCodes.ReceiptReasonRequired, noReason.ErrorCodes.Values.SelectMany(v => v));

        var after = await Receipts().MarkNotReceivedAsync(deal.Id, receiptId, new ReceiptNotReceivedRequest("Nothing arrived in the account yet"));
        Assert.Equal("NotReceived", after.Receipts[0].Status);
        Assert.Equal("Confirmed", after.Status);

        ActAsBuyer();
        var again = await Upload(deal.Id);
        Assert.Equal(2, again.Receipts.Count);
    }

    [Fact]
    public async Task OnlyRightParties_BuyerCannotConfirm_SupplierCannotUpload_OutsiderSeesNothing()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        ActAsSupplier();
        await Assert.ThrowsAsync<ForbiddenException>(() => Upload(deal.Id));

        ActAsBuyer();
        var receiptId = (await Upload(deal.Id)).Receipts[0].Id;
        await Assert.ThrowsAsync<ForbiddenException>(() => Receipts().ConfirmReceiptAsync(deal.Id, receiptId));

        ActAsOutsider();
        await Assert.ThrowsAsync<NotFoundException>(() => Receipts().GetPaymentsAsync(deal.Id));
        await Assert.ThrowsAsync<NotFoundException>(() => Receipts().GetReceiptFileAsync(deal.Id, receiptId));
    }

    [Fact]
    public async Task Admin_CanReadAndDownload_ButNotUpload()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        ActAsBuyer();
        var receiptId = (await Upload(deal.Id)).Receipts[0].Id;

        ActAsAdmin();
        Assert.Single((await Receipts().GetPaymentsAsync(deal.Id)).Receipts);
        var file = await Receipts().GetReceiptFileAsync(deal.Id, receiptId);
        Assert.Equal("image/png", file.ContentType);
        await Assert.ThrowsAsync<ForbiddenException>(() => Upload(deal.Id));
    }

    [Theory]
    [InlineData("virus.png", "exe", ErrorCodes.ReceiptFileType)]       // content isn't an image
    [InlineData("receipt.pdf", "jpg", ErrorCodes.ReceiptFileType)]     // image renamed to .pdf
    [InlineData("receipt.exe", "png", ErrorCodes.ReceiptFileType)]     // extension not allowed
    [InlineData("receipt.png", "empty", ErrorCodes.ReceiptFileRequired)]
    public async Task FileChecks_RejectWrongTypes(string fileName, string content, string code)
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        ActAsBuyer();
        var bytes = content switch { "exe" => Exe, "jpg" => Jpg, "png" => Png, _ => Array.Empty<byte>() };
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Upload(deal.Id, bytes: bytes, fileName: fileName));
        Assert.Contains(code, ex.ErrorCodes.Values.SelectMany(v => v));
        Assert.Empty(_storage.Files);
    }

    [Fact]
    public async Task FileOver5Mb_Rejected_PdfAccepted()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        ActAsBuyer();
        var big = await Assert.ThrowsAsync<ValidationException>(() => Upload(deal.Id, length: 5 * 1024 * 1024 + 1));
        Assert.Contains(ErrorCodes.ReceiptFileTooLarge, big.ErrorCodes.Values.SelectMany(v => v));

        var ok = await Upload(deal.Id, bytes: Pdf, fileName: "تحويل.pdf");
        Assert.Equal("application/pdf", ok.Receipts[0].ContentType);
        Assert.Equal("تحويل.pdf", ok.Receipts[0].FileName);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    [InlineData(100_000.01)]
    [InlineData(10.123)]
    public async Task InvalidAmount_Rejected(decimal amount)
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true, price: 100_000m);
        ActAsBuyer();
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Upload(deal.Id, amount: amount));
        Assert.Contains(ErrorCodes.ReceiptAmountInvalid, ex.ErrorCodes.Values.SelectMany(v => v));
    }

    [Theory]
    [InlineData("Card")]
    [InlineData("1")]
    public async Task UnknownMethod_Rejected(string method)
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        ActAsBuyer();
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Upload(deal.Id, method: method));
        Assert.Contains(ErrorCodes.ReceiptMethodInvalid, ex.ErrorCodes.Values.SelectMany(v => v));
    }

    [Fact]
    public async Task Balance_AfterDelivery_SupplierConfirms_MovesToCompleted()
    {
        var deal = NewDeal(OrderStatus.Delivered, poConfirmed: true, price: 100_000m);
        ActAsBuyer();
        var depositNow = await Assert.ThrowsAsync<ConflictException>(() => Upload(deal.Id, kind: "Deposit"));
        Assert.Equal(ErrorCodes.ReceiptNotAllowedNow, depositNow.GetCode());

        var up = await Upload(deal.Id, kind: "Balance", amount: 70_000m, method: "BankTransfer");
        Assert.Equal("Balance", up.NextReceiptKind);
        Assert.Equal(70_000m, up.Receipts[0].ExpectedAmount);

        ActAsSupplier();
        var done = await Receipts().ConfirmReceiptAsync(deal.Id, up.Receipts[0].Id);
        Assert.Equal("Completed", done.Status);
        var reloaded = Reload(deal.Id);
        Assert.Equal(OrderStatus.Completed, reloaded.Status);
        Assert.NotNull(reloaded.CompletedAtUtc);

        var again = await Assert.ThrowsAsync<ConflictException>(() => Receipts().ConfirmReceiptAsync(deal.Id, up.Receipts[0].Id));
        Assert.Equal(ErrorCodes.ReceiptAlreadyReviewed, again.GetCode());
    }

    [Fact]
    public async Task DepositPercent_ComesFromSettings()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true, price: 100_000m);
        ActAsBuyer();
        var view = await Upload(deal.Id, amount: 40_000m, settings: new PaymentSettings { DepositPercent = 40 });
        Assert.Equal(40_000m, view.ExpectedDeposit);
        Assert.Equal(60_000m, view.ExpectedBalance);
        Assert.Equal(40_000m, view.Receipts[0].ExpectedAmount);
    }

    [Fact]
    public async Task DirectComplete_WithBalanceDue_Returns409()
    {
        var deal = NewDeal(OrderStatus.Delivered, poConfirmed: true);
        ActAsSupplier();
        var ex = await Assert.ThrowsAsync<ConflictException>(() => DealService().CompleteDealAsync(deal.Id));
        Assert.Equal(ErrorCodes.ReceiptBalanceRequired, ex.GetCode());
    }

    [Theory]
    [InlineData(100_000, 30, 30_000, 70_000)]
    [InlineData(1_000.05, 30, 300.02, 700.03)]
    [InlineData(500, 100, 500, 0)]
    public void Amounts_RoundToPiasters(decimal total, decimal percent, decimal deposit, decimal balance)
    {
        Assert.Equal(deposit, PaymentReceiptService.ComputeDeposit(total, percent));
        Assert.Equal(balance, PaymentReceiptService.ComputeBalance(total, percent));
    }

    private sealed class InMemoryFileStorage : IFileStorageService
    {
        public Dictionary<string, byte[]> Files { get; } = new();

        public async Task<string> StoreAsync(Guid companyId, string documentType, string extension, Stream content, CancellationToken cancellationToken = default)
        {
            var key = $"{companyId}/{documentType}/{Guid.NewGuid()}{extension}";
            using var ms = new MemoryStream();
            await content.CopyToAsync(ms, cancellationToken);
            Files[key] = ms.ToArray();
            return key;
        }

        public Task<bool> ExistsAsync(string storageKey, CancellationToken cancellationToken = default) => Task.FromResult(Files.ContainsKey(storageKey));

        public Task<Stream> RetrieveAsync(string storageKey, CancellationToken cancellationToken = default) =>
            Files.TryGetValue(storageKey, out var bytes) ? Task.FromResult<Stream>(new MemoryStream(bytes)) : throw new FileNotFoundException();

        public Task DeleteAsync(string storageKey, CancellationToken cancellationToken = default)
        {
            Files.Remove(storageKey);
            return Task.CompletedTask;
        }
    }
}
