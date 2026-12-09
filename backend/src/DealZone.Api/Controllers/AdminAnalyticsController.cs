using DealZone.Application.Common.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

/// <summary>
/// Platform Analytics and Reporting portal for SystemAdmin.
/// Route: /api/v1/admin/analytics
/// </summary>
[Tags("Admin Analytics")]
[Authorize(Policy = "SystemAdmin")]
[Route("api/v1/admin/analytics")]
public class AdminAnalyticsController : ApiControllerBase
{
    private readonly IAdminService _adminService;

    public AdminAnalyticsController(IAdminService adminService)
    {
        _adminService = adminService;
    }

    /// <summary>
    /// Retrieve real-time platform KPIs, sector breakdown, and historical activity metrics.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetAnalytics(
        [FromQuery] DateTimeOffset? fromDate,
        [FromQuery] DateTimeOffset? toDate,
        CancellationToken cancellationToken)
    {
        var response = await _adminService.GetAnalyticsAsync(fromDate, toDate, cancellationToken);
        return Ok(response);
    }

    /// <summary>
    /// RFQs per delivery governorate and the share that received quotes, filtered by date and sector (root category code).
    /// </summary>
    [HttpGet("governorates")]
    public async Task<IActionResult> GetGovernorateStats(
        [FromQuery] DateTimeOffset? fromDate,
        [FromQuery] DateTimeOffset? toDate,
        [FromQuery] string? sector,
        [FromServices] DealZone.Application.Admin.DTOs.IGovernorateStatsService stats,
        CancellationToken cancellationToken)
        => Ok(await stats.GetRfqStatsAsync(fromDate, toDate, sector, cancellationToken));

    /// <summary>
    /// Export all registered companies with legal/tax status as CSV.
    /// </summary>
    [HttpGet("export/companies")]
    public async Task<IActionResult> ExportCompaniesCsv(CancellationToken cancellationToken)
    {
        var bytes = await _adminService.ExportCompaniesCsvAsync(cancellationToken);
        return File(bytes, "text/csv; charset=utf-8", $"dealzone-companies-{DateTime.UtcNow:yyyyMMdd}.csv");
    }

    /// <summary>
    /// Deal log as CSV (sector, governorate, value, status, dates). Same filters as the on-screen deal log.
    /// Trade names only: no phone, address or e-mail.
    /// </summary>
    [HttpGet("export/deals")]
    public async Task<IActionResult> ExportDealsCsv(
        [FromQuery] DealZone.Application.Admin.DTOs.DealLogFilter filter,
        [FromServices] DealZone.Application.Admin.DTOs.IAdminReportsService reports,
        CancellationToken cancellationToken)
    {
        var bytes = await reports.ExportDealLogCsvAsync(filter, cancellationToken);
        return File(bytes, "text/csv; charset=utf-8", $"dealzone-deals-{DateTime.UtcNow:yyyyMMdd}.csv");
    }
}
