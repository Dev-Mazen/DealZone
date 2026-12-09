using DealZone.Application.Admin.DTOs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

/// <summary>
/// Sector gate: the admin opens or closes a sector without any code change (Stage-Gate).
/// Route: /api/v1/admin/sectors
/// </summary>
[Tags("Admin Sectors")]
[Authorize(Policy = "SystemAdmin")]
[Route("api/v1/admin/sectors")]
public class AdminSectorsController : ApiControllerBase
{
    private readonly ISectorAdminService _sectors;

    public AdminSectorsController(ISectorAdminService sectors) => _sectors = sectors;

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken cancellationToken)
        => Ok(await _sectors.ListAsync(cancellationToken));

    /// <summary>Closed-sector demand: RFQs that arrived while their sector was closed. No contact data.</summary>
    [HttpGet("demand")]
    public async Task<IActionResult> Demand([FromQuery] ClosedSectorDemandFilter filter, CancellationToken cancellationToken)
        => Ok(await _sectors.ListDemandAsync(filter, cancellationToken));

    /// <summary>All spec templates, including the drafts of closed sectors.</summary>
    [HttpGet("spec-templates")]
    public async Task<IActionResult> SpecTemplates(
        [FromServices] DealZone.Application.Rfqs.DTOs.ISectorSpecTemplateService templates,
        CancellationToken cancellationToken)
        => Ok(await templates.ListAsync(includeClosed: true, cancellationToken));

    [HttpPut("{id:guid}/open")]
    public async Task<IActionResult> SetOpen(Guid id, [FromBody] SetSectorOpenRequest request, CancellationToken cancellationToken)
        => Ok(await _sectors.SetOpenAsync(id, request.IsOpen, cancellationToken));
}
