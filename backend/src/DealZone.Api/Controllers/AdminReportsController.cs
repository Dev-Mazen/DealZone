using DealZone.Application.Admin.DTOs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

/// <summary>
/// Admin lists and dashboard counters. Trade names and numbers only (no contact data).
/// Route: /api/v1/admin/reports
/// </summary>
[Tags("Admin Reports")]
[Authorize(Policy = "SystemAdmin")]
[Route("api/v1/admin/reports")]
public class AdminReportsController : ApiControllerBase
{
    private readonly IAdminReportsService _reports;

    public AdminReportsController(IAdminReportsService reports) => _reports = reports;

    /// <summary>Published RFQs with no quote after the configured number of hours (AdminReports:NoQuoteHours).</summary>
    [HttpGet("no-quote-rfqs")]
    public async Task<IActionResult> NoQuoteRfqs([FromQuery] NoQuoteRfqFilter filter, CancellationToken cancellationToken)
        => Ok(await _reports.ListNoQuoteRfqsAsync(filter, cancellationToken));

    /// <summary>Every deal with sector, governorate, value, status and dates.</summary>
    [HttpGet("deals")]
    public async Task<IActionResult> Deals([FromQuery] DealLogFilter filter, CancellationToken cancellationToken)
        => Ok(await _reports.ListDealLogAsync(filter, cancellationToken));

    [HttpGet("counters")]
    public async Task<IActionResult> Counters(CancellationToken cancellationToken)
        => Ok(await _reports.GetCountersAsync(cancellationToken));
}
