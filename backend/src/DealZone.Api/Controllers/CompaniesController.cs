using Microsoft.AspNetCore.RateLimiting;
using DealZone.Api.Options;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Validation;
using DealZone.Application.Companies.DTOs;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

[Tags("Companies")]
[Authorize]
[Route("api/v1/companies")]
public class CompaniesController : ApiControllerBase
{
    private readonly ICompanyService _companyService;

    public CompaniesController(ICompanyService companyService)
    {
        _companyService = companyService;
    }

    [HttpPost]
    public async Task<IActionResult> CreateCompany(
        [FromBody] CreateCompanyRequest request,
        [FromServices] IValidator<CreateCompanyRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        var response = await _companyService.CreateCompanyAsync(request, cancellationToken);
        return CreatedAtAction(nameof(GetMyCompany), response);
    }

    [HttpGet("me")]
    public async Task<IActionResult> GetMyCompany(CancellationToken cancellationToken)
    {
        var response = await _companyService.GetMyCompanyAsync(cancellationToken);
        return Ok(response);
    }

    [Authorize(Policy = "CompanyAdmin")]
    [HttpPut("me")]
    public async Task<IActionResult> UpdateMyCompany(
        [FromBody] UpdateCompanyProfileRequest request,
        [FromServices] IValidator<UpdateCompanyProfileRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        var response = await _companyService.UpdateMyCompanyProfileAsync(request, cancellationToken);
        return Ok(response);
    }

    [HttpGet("me/contact-details")]
    public async Task<IActionResult> GetMyCompanyContactDetails(CancellationToken cancellationToken)
    {
        var response = await _companyService.GetMyCompanyContactDetailsAsync(cancellationToken);
        return Ok(response);
    }

    // ─── Phase B: Company Member Management ──────────────────────────────────

    [HttpGet("me/members")]
    public async Task<IActionResult> GetMyCompanyMembers(CancellationToken cancellationToken)
    {
        var members = await _companyService.GetMyCompanyMembersAsync(cancellationToken);
        return Ok(members);
    }

    [Authorize(Policy = "CompanyAdmin")]
    [HttpPost("me/members")]
    public async Task<IActionResult> AddCompanyMember(
        [FromBody] AddCompanyMemberRequest request,
        [FromServices] IValidator<AddCompanyMemberRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        var member = await _companyService.AddCompanyMemberAsync(request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, member);
    }

    [Authorize(Policy = "CompanyAdmin")]
    [HttpPut("me/members/{userId:guid}/role")]
    public async Task<IActionResult> UpdateCompanyMemberRole(
        [FromRoute] Guid userId,
        [FromBody] UpdateCompanyMemberRoleRequest request,
        [FromServices] IValidator<UpdateCompanyMemberRoleRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        var member = await _companyService.UpdateCompanyMemberRoleAsync(userId, request, cancellationToken);
        return Ok(member);
    }

    [Authorize(Policy = "CompanyAdmin")]
    [HttpDelete("me/members/{userId:guid}")]
    public async Task<IActionResult> RemoveCompanyMember(
        [FromRoute] Guid userId,
        CancellationToken cancellationToken)
    {
        await _companyService.RemoveCompanyMemberAsync(userId, cancellationToken);
        return NoContent();
    }

    // ─── Phase B: Supplier Directory & Public Company Profile ────────────────

    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.PublicRead)]
    [HttpGet("")]
    public async Task<IActionResult> GetPublicSuppliers(
        [FromQuery] CompanyDirectoryFilter filter,
        CancellationToken cancellationToken)
    {
        var result = await _companyService.GetPublicSuppliersAsync(filter, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// Supplier industry sectors for the directory filter, read from configuration.
    /// Off-scope sectors are included only when the OffScopeSupplierSectors flag is ON.
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.PublicRead)]
    [HttpGet("industry-sectors")]
    [ProducesResponseType(typeof(IReadOnlyList<IndustrySectorResponse>), StatusCodes.Status200OK)]
    public IActionResult GetIndustrySectors([FromServices] IIndustrySectorCatalog sectorCatalog)
        => Ok(sectorCatalog.GetVisible());

    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.PublicRead)]
    [HttpGet("{companyId:guid}")]
    [HttpGet("{companyId:guid}/profile")]
    public async Task<IActionResult> GetPublicCompanyProfile(
        [FromRoute] Guid companyId,
        CancellationToken cancellationToken)
    {
        var profile = await _companyService.GetPublicCompanyProfileAsync(companyId, cancellationToken);
        return Ok(profile);
    }
}

