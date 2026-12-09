using DealZone.Application.Admin.DTOs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

/// <summary>
/// Commission settings (rate, min, max, free deals). Settings are stored even while the Commission flag is OFF.
/// Route: /api/v1/admin/commission
/// </summary>
[Tags("Admin Commission")]
[Authorize(Policy = "SystemAdmin")]
[Route("api/v1/admin/commission")]
public class AdminCommissionController : ApiControllerBase
{
    private readonly ICommissionAdminService _commission;

    public AdminCommissionController(ICommissionAdminService commission) => _commission = commission;

    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
        => Ok(await _commission.GetAsync(cancellationToken));

    [HttpPut]
    public async Task<IActionResult> Update([FromBody] UpdateCommissionSettingsRequest request, CancellationToken cancellationToken)
        => Ok(await _commission.UpdateAsync(request, cancellationToken));

    [HttpGet("audit")]
    public async Task<IActionResult> Audit([FromQuery] int take, CancellationToken cancellationToken)
        => Ok(await _commission.ListAuditAsync(take <= 0 ? 50 : take, cancellationToken));
}
