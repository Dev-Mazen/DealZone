using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Deals.DTOs;
using DealZone.Application.Deals.Validators;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Privacy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using MsOptions = Microsoft.Extensions.Options.Options;

namespace DealZone.IntegrationTests.Orders;

/// <summary>Item 20 part 2: who may open / reply / add evidence, upload rules, each outcome, history rows, profile counts.</summary>
public class DisputeFlowTests : OrderFlowTestBase
{
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4];
    private static readonly byte[] Exe = [0x4D, 0x5A, 0x90, 0x00, 1, 2, 3, 4];

    private readonly MemStorage _storage = new();

    private DisputeEvidenceService Evidence(int maxPerCompany = 5, long maxBytes = 5 * 1024 * 1024) => new(
        Db, User, _storage, TestServiceKit.NoOp<INotificationService>(), Clock,
        new UploadValidator(MsOptions.Create(new UploadSettings { Receipt = new UploadLimit { MaxBytes = maxBytes } })),
        MsOptions.Create(new DisputeSettings { MaxEvidencePerCompany = maxPerCompany }),
        new DisputeResponseRequestValidator(), NullLogger<DisputeEvidenceService>.Instance);

    private async Task<(Deal Deal, Guid DisputeId)> OpenedDispute(OrderStatus status = OrderStatus.DepositPaid)
    {
        var deal = NewDeal(status, poConfirmed: true);
        ActAsBuyer();
        var dispute = await DealService().OpenDisputeAsync(deal.Id, new CreateDisputeRequest(DisputeCategory.QualityDefect, "The fabric GSM is lower than agreed."));
        Db.ChangeTracker.Clear();
        return (deal, dispute.Id);
    }

    private Task<DisputeDetailResponse> AddFile(Guid dealId, Guid disputeId, byte[]? bytes = null, string name = "proof.png", string? note = "photo", DisputeEvidenceService? svc = null)
    {
        bytes ??= Png;
        return (svc ?? Evidence()).AddEvidenceAsync(dealId, disputeId, note, new MemoryStream(bytes), name, bytes.Length);
    }

    // ----- opening -----

    [Fact]
    public async Task Open_BeforePoConfirmed_Returns409WithCode()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: false);
        ActAsBuyer();
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            DealService().OpenDisputeAsync(deal.Id, new CreateDisputeRequest(DisputeCategory.Other, "Something is wrong here.")));
        Assert.Equal(ErrorCodes.DisputeNotAllowedNow, ex.GetCode());
    }

    [Fact]
    public async Task Open_ByOutsider_IsRejected()
    {
        var deal = NewDeal(OrderStatus.DepositPaid, poConfirmed: true);
        ActAsOutsider();
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            DealService().OpenDisputeAsync(deal.Id, new CreateDisputeRequest(DisputeCategory.Other, "Something is wrong here.")));
    }

    [Fact]
    public async Task Open_ByEitherParty_MovesToDisputed_KeepsPreviousStatus_WritesHistory()
    {
        var (deal, _) = await OpenedDispute(OrderStatus.Delivered);
        var d = Reload(deal.Id);
        Assert.Equal(OrderStatus.Disputed, d.Status);
        Assert.Equal(OrderStatus.Delivered, d.PreviousStatus);
        Assert.Contains(Db.OrderStatusHistory.Where(h => h.DealId == deal.Id), h => h.ToStatus == OrderStatus.Disputed && h.Note == "dispute.opened");

        var supplierDeal = NewDeal(OrderStatus.DepositPaid, poConfirmed: true);
        ActAsSupplier();
        await DealService().OpenDisputeAsync(supplierDeal.Id, new CreateDisputeRequest(DisputeCategory.TermsViolation, "The buyer changed the agreed terms."));
        Assert.Equal(OrderStatus.Disputed, Reload(supplierDeal.Id).Status);
    }

    [Fact]
    public async Task Open_Twice_Returns409WithCode()
    {
        var (deal, _) = await OpenedDispute();
        ActAsSupplier();
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            DealService().OpenDisputeAsync(deal.Id, new CreateDisputeRequest(DisputeCategory.Other, "Another dispute please.")));
        Assert.Equal(ErrorCodes.DisputeAlreadyOpen, ex.GetCode());
    }

    // ----- reply -----

    [Fact]
    public async Task Reply_OnlyTheOtherParty_Once()
    {
        var (deal, id) = await OpenedDispute();

        ActAsBuyer(); // the opener
        var own = await Assert.ThrowsAsync<ConflictException>(() => Evidence().RespondAsync(deal.Id, id, new DisputeResponseRequest("I want to add more details.")));
        Assert.Equal(ErrorCodes.DisputeOwnDispute, own.GetCode());

        ActAsOutsider();
        await Assert.ThrowsAsync<NotFoundException>(() => Evidence().RespondAsync(deal.Id, id, new DisputeResponseRequest("I am not part of this deal.")));

        ActAsAdmin();
        await Assert.ThrowsAsync<ForbiddenException>(() => Evidence().RespondAsync(deal.Id, id, new DisputeResponseRequest("Admins do not reply here.")));

        ActAsSupplier();
        await Assert.ThrowsAsync<DealZone.Application.Common.Exceptions.ValidationException>(() => Evidence().RespondAsync(deal.Id, id, new DisputeResponseRequest("short")));
        var after = await Evidence().RespondAsync(deal.Id, id, new DisputeResponseRequest("The goods match the agreed specification."));
        Assert.Equal("UnderReview", after.Status);
        Assert.Equal("The goods match the agreed specification.", after.ResponseNote);
        Assert.Equal(Supplier.Id, after.RespondedByCompanyId);

        var twice = await Assert.ThrowsAsync<ConflictException>(() => Evidence().RespondAsync(deal.Id, id, new DisputeResponseRequest("A second reply from the supplier.")));
        Assert.Equal(ErrorCodes.DisputeAlreadyResponded, twice.GetCode());
    }

    // ----- evidence upload rules -----

    [Fact]
    public async Task Evidence_BothPartiesCanAdd_OutsiderAndAdminCannot_FileStoredOutsideWww()
    {
        var (deal, id) = await OpenedDispute();

        ActAsBuyer();
        var afterBuyer = await AddFile(deal.Id, id);
        Assert.Single(afterBuyer.Evidence!);
        Assert.True(afterBuyer.Evidence![0].IsMine);
        Assert.Equal("image/png", afterBuyer.Evidence[0].ContentType);

        ActAsSupplier();
        var afterSupplier = await AddFile(deal.Id, id, name: "counter.png");
        Assert.Equal(2, afterSupplier.Evidence!.Count);
        Assert.Single(afterSupplier.Evidence.Where(e => e.IsMine));

        ActAsOutsider();
        await Assert.ThrowsAsync<NotFoundException>(() => AddFile(deal.Id, id));
        await Assert.ThrowsAsync<NotFoundException>(() => Evidence().GetAsync(deal.Id, id));

        ActAsAdmin();
        await Assert.ThrowsAsync<ForbiddenException>(() => AddFile(deal.Id, id));
        var adminView = await Evidence().GetAsync(deal.Id, id);
        Assert.Equal(2, adminView.Evidence!.Count); // the admin sees both sides

        Assert.All(_storage.Files.Keys, k => Assert.Contains("dispute-evidence", k));
    }

    [Fact]
    public async Task Evidence_WrongType_TooBig_Empty_AreRejectedWithCodes()
    {
        var (deal, id) = await OpenedDispute();
        ActAsBuyer();

        var exe = await Assert.ThrowsAsync<DealZone.Application.Common.Exceptions.ValidationException>(() => AddFile(deal.Id, id, Exe, "virus.png"));
        Assert.Contains(ErrorCodes.ReceiptFileType, exe.ErrorCodes.Values.SelectMany(v => v));

        var ext = await Assert.ThrowsAsync<DealZone.Application.Common.Exceptions.ValidationException>(() => AddFile(deal.Id, id, Png, "notes.txt"));
        Assert.Contains(ErrorCodes.ReceiptFileType, ext.ErrorCodes.Values.SelectMany(v => v));

        var big = await Assert.ThrowsAsync<DealZone.Application.Common.Exceptions.ValidationException>(() => AddFile(deal.Id, id, svc: Evidence(maxBytes: 8)));
        Assert.Contains(ErrorCodes.ReceiptFileTooLarge, big.ErrorCodes.Values.SelectMany(v => v));

        await Assert.ThrowsAsync<DealZone.Application.Common.Exceptions.ValidationException>(() =>
            Evidence().AddEvidenceAsync(deal.Id, id, "x", new MemoryStream(), "empty.png", 0));
        Assert.Empty(_storage.Files);
    }

    [Fact]
    public async Task Evidence_LimitPerCompanyComesFromConfig()
    {
        var (deal, id) = await OpenedDispute();
        ActAsBuyer();
        await AddFile(deal.Id, id, svc: Evidence(maxPerCompany: 1));
        var ex = await Assert.ThrowsAsync<ConflictException>(() => AddFile(deal.Id, id, svc: Evidence(maxPerCompany: 1)));
        Assert.Equal(ErrorCodes.DisputeEvidenceLimit, ex.GetCode());

        ActAsSupplier(); // the limit is per company
        await AddFile(deal.Id, id, svc: Evidence(maxPerCompany: 1));
    }

    [Fact]
    public async Task Evidence_FileDownload_PartiesOnly()
    {
        var (deal, id) = await OpenedDispute();
        ActAsBuyer();
        var res = await AddFile(deal.Id, id);
        var evidenceId = res.Evidence![0].Id;

        ActAsSupplier();
        var file = await Evidence().GetFileAsync(deal.Id, id, evidenceId);
        Assert.Equal("image/png", file.ContentType);

        ActAsOutsider();
        await Assert.ThrowsAsync<NotFoundException>(() => Evidence().GetFileAsync(deal.Id, id, evidenceId));
    }

    // ----- admin outcomes -----

    [Fact]
    public async Task Resolve_ByNonAdmin_IsForbidden()
    {
        var (_, id) = await OpenedDispute();
        ActAsSupplier();
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            DealService().ResolveDisputeAsync(id, new ResolveDisputeRequest(DisputeResolutionAction.ResumeDeal, "Continue please.")));
    }

    [Fact]
    public async Task Resolve_Continue_ReturnsToPreviousStatus_WithHistory()
    {
        var (deal, id) = await OpenedDispute(OrderStatus.Delivered);
        ActAsAdmin();
        var res = await DealService().ResolveDisputeAsync(id, new ResolveDisputeRequest(DisputeResolutionAction.ResumeDeal, "Spec matches, continue."));
        Assert.Equal("Resolved", res.Status);
        Assert.Equal("Delivered", res.ResolutionTargetStatus);
        var d = Reload(deal.Id);
        Assert.Equal(OrderStatus.Delivered, d.Status);
        Assert.Null(d.PreviousStatus);
        var h = Db.OrderStatusHistory.Single(x => x.DealId == deal.Id && x.Note == "dispute.resumed");
        Assert.Equal(OrderStatus.Disputed, h.FromStatus);
        Assert.Equal(OrderActor.Admin, h.Actor);
    }

    [Fact]
    public async Task Resolve_Cancel_CancelsTheDeal_WithHistory()
    {
        var (deal, id) = await OpenedDispute();
        ActAsAdmin();
        var res = await DealService().ResolveDisputeAsync(id, new ResolveDisputeRequest(DisputeResolutionAction.CancelDeal, "Goods are unusable."));
        Assert.Null(res.ResolutionTargetStatus);
        var d = Reload(deal.Id);
        Assert.Equal(OrderStatus.Cancelled, d.Status);
        Assert.NotNull(d.CancelledAtUtc);
        Assert.Single(Db.OrderStatusHistory, x => x.DealId == deal.Id && x.Note == "dispute.cancelled");
    }

    [Theory]
    [InlineData(OrderStatus.Confirmed)]
    [InlineData(OrderStatus.DepositPaid)]
    [InlineData(OrderStatus.Delivered)]
    [InlineData(OrderStatus.Completed)]
    public async Task Resolve_ReturnToStatus_MovesToTheChosenStatus_WithHistory(OrderStatus target)
    {
        var (deal, id) = await OpenedDispute(OrderStatus.Delivered);
        ActAsAdmin();
        var res = await DealService().ResolveDisputeAsync(id, new ResolveDisputeRequest(DisputeResolutionAction.ReturnToStatus, "Back to an earlier step.", target));
        Assert.Equal(target.ToString(), res.ResolutionTargetStatus);
        Assert.Equal(target, Reload(deal.Id).Status);
        var h = Db.OrderStatusHistory.Single(x => x.DealId == deal.Id && x.Note == "dispute.returned");
        Assert.Equal(target, h.ToStatus);
    }

    [Theory]
    [InlineData(null)]
    [InlineData(OrderStatus.Cancelled)]
    [InlineData(OrderStatus.Rated)]
    [InlineData(OrderStatus.AwaitingQuotes)]
    public async Task Resolve_ReturnToStatus_WithoutAValidTarget_IsRejected(OrderStatus? target)
    {
        var (deal, id) = await OpenedDispute();
        ActAsAdmin();
        var ex = await Assert.ThrowsAsync<DealZone.Application.Common.Exceptions.ValidationException>(() =>
            DealService().ResolveDisputeAsync(id, new ResolveDisputeRequest(DisputeResolutionAction.ReturnToStatus, "Back to an earlier step.", target)));
        Assert.Contains(ErrorCodes.DisputeTargetInvalid, ex.ErrorCodes.Values.SelectMany(v => v));
        Assert.Equal(OrderStatus.Disputed, Reload(deal.Id).Status); // nothing changed
    }

    [Fact]
    public async Task Resolve_NotesRequired_AndOnlyOnce_AndClosesEvidence()
    {
        var (deal, id) = await OpenedDispute();
        ActAsAdmin();
        var noNotes = await Assert.ThrowsAsync<DealZone.Application.Common.Exceptions.ValidationException>(() =>
            DealService().ResolveDisputeAsync(id, new ResolveDisputeRequest(DisputeResolutionAction.ResumeDeal, "")));
        Assert.Contains(ErrorCodes.DisputeNotesRequired, noNotes.ErrorCodes.Values.SelectMany(v => v));

        await DealService().ResolveDisputeAsync(id, new ResolveDisputeRequest(DisputeResolutionAction.ResumeDeal, "Continue the order."));
        var again = await Assert.ThrowsAsync<ConflictException>(() =>
            DealService().ResolveDisputeAsync(id, new ResolveDisputeRequest(DisputeResolutionAction.CancelDeal, "Changed my mind.")));
        Assert.Equal(ErrorCodes.DisputeClosed, again.GetCode());

        ActAsBuyer();
        var late = await Assert.ThrowsAsync<ConflictException>(() => AddFile(deal.Id, id));
        Assert.Equal(ErrorCodes.DisputeClosed, late.GetCode());
    }

    // ----- profile counts -----

    [Fact]
    public async Task ProfileCounts_SplitByTheAdminsSide_AndNeverTouchRatings()
    {
        // Buyer opened; admin sided with the opener (buyer) -> for the buyer, against the supplier.
        var (_, id1) = await OpenedDispute();
        ActAsAdmin();
        await DealService().ResolveDisputeAsync(id1, new ResolveDisputeRequest(DisputeResolutionAction.CancelDeal, "Buyer is right.", null, DisputeFavor.Opener));

        // Buyer opened; admin sided with the other party (supplier).
        var (_, id2) = await OpenedDispute();
        ActAsAdmin();
        await DealService().ResolveDisputeAsync(id2, new ResolveDisputeRequest(DisputeResolutionAction.ResumeDeal, "Supplier is right.", null, DisputeFavor.OtherParty));

        // Neutral outcome and an unresolved one.
        var (_, id3) = await OpenedDispute();
        ActAsAdmin();
        await DealService().ResolveDisputeAsync(id3, new ResolveDisputeRequest(DisputeResolutionAction.ResumeDeal, "No clear fault.", null, DisputeFavor.Neutral));
        await OpenedDispute();

        var reviewsBefore = await Db.Reviews.CountAsync();
        var company = new CompanyService(Db, User, Clock, TestServiceKit.NoOp<ICurrentCompanyContext>());

        var supplier = (await company.GetPublicCompanyProfileAsync(Supplier.Id)).Disputes!;
        // Dispute 1: the admin sided with the buyer (against the supplier); dispute 2 with the supplier; dispute 3 neither; the 4th is still open.
        Assert.Equal((1, 1, 1), (supplier.ResolvedInFavor, supplier.ResolvedAgainst, supplier.ResolvedNeutral));
        Assert.Equal(reviewsBefore, await Db.Reviews.CountAsync());

        var outsider = (await company.GetPublicCompanyProfileAsync(Outsider.Id)).Disputes!;
        Assert.Equal((0, 0, 0), (outsider.ResolvedInFavor, outsider.ResolvedAgainst, outsider.ResolvedNeutral));
    }

    private sealed class MemStorage : IFileStorageService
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
            Files.TryGetValue(storageKey, out var b) ? Task.FromResult<Stream>(new MemoryStream(b)) : throw new FileNotFoundException();

        public Task DeleteAsync(string storageKey, CancellationToken cancellationToken = default)
        {
            Files.Remove(storageKey);
            return Task.CompletedTask;
        }
    }
}
