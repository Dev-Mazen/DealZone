using DealZone.Application.Common.Interfaces;
using DealZone.Application.Deals.DTOs;
using DealZone.Domain.Deals;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

/// <summary>
/// Administrative endpoints for managing and resolving commercial deal disputes.
/// Requires platform administrator authorization.
/// Route: /api/v1/admin/disputes
/// </summary>
[Tags("Admin Disputes")]
[Authorize(Policy = "SystemAdmin")]
[Route("api/v1/admin/disputes")]
public class AdminDisputesController : ApiControllerBase
{
    private readonly IDealService _dealService;

    public AdminDisputesController(IDealService dealService)
    {
        _dealService = dealService;
    }

    /// <summary>
    /// List all disputes across deals with optional status filter and pagination.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetDisputes(
        [FromQuery] DisputeStatus? status,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var response = await _dealService.GetAdminDisputesAsync(status, pageNumber, pageSize, cancellationToken);
        return Ok(response);
    }

    /// <summary>
    /// Get details of a specific dispute and its associated deal.
    /// </summary>
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetDisputeById(Guid id, [FromServices] IDisputeEvidenceService evidence, CancellationToken cancellationToken)
    {
        // Both sides' reply and evidence (the deal summary comes from the list/detail of the deal).
        var summary = await _dealService.GetAdminDisputeByIdAsync(id, cancellationToken);
        var full = await evidence.GetAsync(summary.DealId, id, cancellationToken);
        return Ok(full with { Deal = summary.Deal });
    }

    /// <summary>
    /// Resolve a dispute: continue the deal, cancel it, or return it to an earlier status. Written to the status history.
    /// </summary>
    [HttpPost("{id:guid}/resolve")]
    public async Task<IActionResult> ResolveDispute(
        Guid id,
        [FromBody] ResolveDisputeRequest request,
        CancellationToken cancellationToken)
    {
        var response = await _dealService.ResolveDisputeAsync(id, request, cancellationToken);
        return Ok(response);
    }
}

