using DealZone.Application.Deals.DTOs;

namespace DealZone.Application.Common.Interfaces;

/// <summary>
/// The two sides of a dispute: the other party's reply and evidence files from both parties.
/// Only the two parties of the deal and the admin can read; outsiders get 404.
/// </summary>
public interface IDisputeEvidenceService
{
    /// <summary>The dispute with both sides' reply and evidence. Party or admin.</summary>
    Task<DisputeDetailResponse> GetAsync(Guid dealId, Guid disputeId, CancellationToken cancellationToken = default);

    /// <summary>The party that did NOT open the dispute replies (once).</summary>
    Task<DisputeDetailResponse> RespondAsync(Guid dealId, Guid disputeId, DisputeResponseRequest request, CancellationToken cancellationToken = default);

    /// <summary>Either party adds one file (JPG/PNG/PDF, size-limited) with an optional note.</summary>
    Task<DisputeDetailResponse> AddEvidenceAsync(
        Guid dealId, Guid disputeId, string? note, Stream content, string fileName, long length, CancellationToken cancellationToken = default);

    Task<DisputeEvidenceFileResult> GetFileAsync(Guid dealId, Guid disputeId, Guid evidenceId, CancellationToken cancellationToken = default);
}
