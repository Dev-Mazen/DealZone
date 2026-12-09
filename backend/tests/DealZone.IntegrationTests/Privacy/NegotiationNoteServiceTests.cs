using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Purchasing.DTOs;
using DealZone.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;

namespace DealZone.IntegrationTests.Privacy;

/// <summary>The API itself rejects contact details and long notes in negotiations (not only the UI).</summary>
public class NegotiationNoteServiceTests
{
    private static NegotiationService Service() => new(TestServiceKit.NewContext(), new FakeCurrentUser { Id = Guid.NewGuid() },
        new FixedClock(), TestServiceKit.NoOp<INotificationService>(), NullLogger<NegotiationService>.Instance);

    [Fact]
    public async Task Create_WithPhoneInNotes_IsRejected()
    {
        var ex = await Assert.ThrowsAsync<ValidationException>(() =>
            Service().CreateNegotiationAsync(new CreateProductNegotiationRequest(Guid.NewGuid(), 10, 5, Notes: "call 01012345678")));
        Assert.Contains("phone", ex.Message + string.Join(" ", ex.Errors.SelectMany(e => e.Value)), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Counter_WithEmailInNotes_IsRejected()
    {
        await Assert.ThrowsAsync<ValidationException>(() =>
            Service().CounterNegotiationAsync(Guid.NewGuid(), new CounterNegotiationRequest(9, Notes: "sales@weaver.com")));
    }

    [Fact]
    public async Task Counter_WithTooLongNote_IsRejected()
    {
        await Assert.ThrowsAsync<ValidationException>(() =>
            Service().CounterNegotiationAsync(Guid.NewGuid(), new CounterNegotiationRequest(9, Notes: new string('x', 301))));
    }

    [Fact]
    public async Task Reject_WithLinkInReason_IsRejected()
    {
        await Assert.ThrowsAsync<ValidationException>(() =>
            Service().RejectNegotiationAsync(Guid.NewGuid(), new RejectNegotiationRequest("see www.other-offer.com")));
    }
}
