using DealZone.Application.Common.Privacy;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Models;
using DealZone.Application.Companies.DTOs;
using DealZone.Domain.Common;
using DealZone.Domain.Companies;
using DealZone.Domain.Exceptions;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Options;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Services;

public class CompanyService : ICompanyService
{
    private readonly DealZoneDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _dateTimeProvider;
    private readonly ICurrentCompanyContext _currentCompany;
    private readonly RoutingSettings? _routing;

    public CompanyService(
        DealZoneDbContext context,
        ICurrentUser currentUser,
        IDateTimeProvider dateTimeProvider,
        ICurrentCompanyContext currentCompany,
        IOptions<RoutingSettings>? routing = null)
    {
        _routing = routing?.Value;
        _context = context;
        _currentUser = currentUser;
        _dateTimeProvider = dateTimeProvider;
        _currentCompany = currentCompany;
    }

    public async Task<CompanyResponse> CreateCompanyAsync(CreateCompanyRequest request, CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.Id;
        if (!userId.HasValue)
        {
            throw new UnauthorizedException("User is not authenticated.");
        }

        var existingMembership = await _context.CompanyMembers
            .AnyAsync(m => m.UserId == userId.Value && m.IsActive, cancellationToken);

        if (existingMembership)
        {
            throw new ConflictException("User already belongs to an active company.");
        }

        var crLower = string.IsNullOrWhiteSpace(request.CommercialRegistrationNumber) ? null : request.CommercialRegistrationNumber.Trim();
        var taxLower = string.IsNullOrWhiteSpace(request.TaxIdNumber) ? null : request.TaxIdNumber.Trim();

        var regConflict = await _context.CompanyContactDetails
            .AnyAsync(c => (crLower != null && c.CommercialRegistrationNumber == crLower) || (taxLower != null && c.TaxIdNumber == taxLower), cancellationToken);

        if (regConflict)
        {
            throw new ConflictException("A company with this Commercial Registration or Tax ID already exists.");
        }

        if (string.IsNullOrWhiteSpace(request.CompanyType) ||
            !Enum.TryParse<CompanyType>(request.CompanyType, true, out var companyType))
        {
            throw new ValidationException("CompanyType", "An explicit company type ('Buyer' or 'Supplier') is required.");
        }

        // Phase 3.5: the sector comes from the sector table (open or closed). A closed sector is still accepted:
        // the company is registered and kept, and consent to be told when it opens is stored with its time.
        Guid? sectorId = null;
        var notifyConsent = false;
        if (request.SectorId.HasValue)
        {
            var sector = await _context.MaterialCategories.AsNoTracking()
                .Where(c => c.Id == request.SectorId.Value && c.ParentCategoryId == null && !c.IsArchived)
                .Select(c => new { c.Id, c.IsOpen })
                .FirstOrDefaultAsync(cancellationToken)
                ?? throw new DealZone.Application.Common.Exceptions.ValidationException(
                    nameof(request.SectorId), "The sector is not valid.", ErrorCodes.SectorInvalid);
            sectorId = sector.Id;
            notifyConsent = request.NotifyOnSectorOpen && !sector.IsOpen;
        }

        var company = new Company
        {
            CompanyType = companyType,
            LegalName = string.IsNullOrWhiteSpace(request.LegalName) ? request.TradeName.Trim() : request.LegalName.Trim(),
            TradeName = request.TradeName.Trim(),
            MinimumOrder = string.IsNullOrWhiteSpace(request.MinimumOrder) ? null : request.MinimumOrder.Trim(),
            IssuesInvoices = request.IssuesInvoices,
            EstablishedYear = request.EstablishedYear,
            IndustrySector = request.IndustrySector.Trim(),
            SectorId = sectorId,
            NotifyOnSectorOpen = notifyConsent,
            NotifyConsentAtUtc = notifyConsent ? _dateTimeProvider.UtcNow : null,
            City = request.City.Trim(),
            Governorate = request.Governorate.Trim(),
            GovernorateCode = await GovernorateCodes.ResolveAsync(_context, request.Governorate, cancellationToken),
            Description = request.Description?.Trim(),
            Website = request.Website?.Trim(),
            VerificationStatus = CompanyVerificationStatus.Pending,
            PrimaryContactUserId = userId.Value,
            IsActive = true
        };

        var contactDetails = new CompanyContactDetails
        {
            CompanyId = company.Id,
            Company = company,
            TaxIdNumber = taxLower,
            CommercialRegistrationNumber = crLower,
            CorporateEmail = request.CorporateEmail.Trim().ToLowerInvariant(),
            CorporatePhone = request.CorporatePhone.Trim(),
            AddressLine1 = request.AddressLine1.Trim(),
            AddressLine2 = request.AddressLine2?.Trim(),
            PostalCode = request.PostalCode?.Trim(),
            CreatedAtUtc = _dateTimeProvider.UtcNow
        };

        var member = new CompanyMember
        {
            CompanyId = company.Id,
            Company = company,
            UserId = userId.Value,
            Role = CompanyRole.Owner,
            IsPrimary = true,
            IsActive = true,
            JoinedAtUtc = _dateTimeProvider.UtcNow
        };

        _context.Companies.Add(company);
        _context.CompanyContactDetails.Add(contactDetails);
        _context.CompanyMembers.Add(member);

        await _context.SaveChangesAsync(cancellationToken);

        return ToResponse(company);
    }

    public async Task<CompanyResponse> GetMyCompanyAsync(CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.Id;
        if (!userId.HasValue)
        {
            throw new UnauthorizedException("User is not authenticated.");
        }

        var member = await _context.CompanyMembers
            .Include(m => m.Company)
            .FirstOrDefaultAsync(m => m.UserId == userId.Value && m.IsActive, cancellationToken);

        if (member?.Company == null)
        {
            throw new NotFoundException("No active company found for the current user.");
        }

        var c = member.Company;
        return ToResponse(c);
    }

    public async Task<CompanyResponse> UpdateMyCompanyProfileAsync(UpdateCompanyProfileRequest request, CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.Id;
        if (!userId.HasValue)
        {
            throw new UnauthorizedException("User is not authenticated.");
        }

        var member = await _context.CompanyMembers
            .Include(m => m.Company)
            .FirstOrDefaultAsync(m => m.UserId == userId.Value && m.IsActive, cancellationToken);

        if (member?.Company == null)
        {
            throw new NotFoundException("No active company found for the current user.");
        }

        if (member.Role != CompanyRole.Owner && member.Role != CompanyRole.Admin)
        {
            throw new ForbiddenException("Only company Owners or Admins are authorized to update company profile.");
        }

        member.Company.TradeName = request.TradeName.Trim();
        member.Company.City = request.City.Trim();
        member.Company.Governorate = request.Governorate.Trim();
        member.Company.GovernorateCode = await GovernorateCodes.ResolveAsync(_context, request.Governorate, cancellationToken);
        member.Company.Description = request.Description?.Trim();
        member.Company.Website = request.Website?.Trim();
        member.Company.MinimumOrder = string.IsNullOrWhiteSpace(request.MinimumOrder) ? null : request.MinimumOrder.Trim();
        member.Company.EstablishedYear = request.EstablishedYear;

        await _context.SaveChangesAsync(cancellationToken);

        var c = member.Company;
        return ToResponse(c);
    }

    public async Task<CompanyContactDetailsResponse> GetMyCompanyContactDetailsAsync(CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.Id;
        if (!userId.HasValue)
        {
            throw new UnauthorizedException("User is not authenticated.");
        }

        var member = await _context.CompanyMembers
            .FirstOrDefaultAsync(m => m.UserId == userId.Value && m.IsActive, cancellationToken);

        if (member == null)
        {
            throw new NotFoundException("No active company found for the current user.");
        }

        var contact = await _context.CompanyContactDetails
            .FirstOrDefaultAsync(cd => cd.CompanyId == member.CompanyId, cancellationToken);

        if (contact == null)
        {
            throw new NotFoundException("Company contact details not found.");
        }

        return new CompanyContactDetailsResponse(
            contact.CompanyId,
            contact.TaxIdNumber,
            contact.CommercialRegistrationNumber,
            contact.CorporateEmail,
            contact.CorporatePhone,
            contact.AddressLine1,
            contact.AddressLine2,
            contact.PostalCode,
            contact.CreatedAtUtc,
            contact.LastModifiedAtUtc);
    }

    // ─── Phase B: Company Member Management ──────────────────────────────────

    public async Task<List<CompanyMemberResponse>> GetMyCompanyMembersAsync(CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.Id;
        if (!userId.HasValue)
        {
            throw new UnauthorizedException("User is not authenticated.");
        }

        var callerMember = await _context.CompanyMembers
            .FirstOrDefaultAsync(m => m.UserId == userId.Value && m.IsActive, cancellationToken);

        if (callerMember == null)
        {
            throw new NotFoundException("No active company found for the current user.");
        }

        var members = await _context.CompanyMembers
            .Include(m => m.User)
            .Where(m => m.CompanyId == callerMember.CompanyId && m.IsActive)
            .OrderByDescending(m => m.Role == CompanyRole.Owner)
            .ThenByDescending(m => m.Role == CompanyRole.Admin)
            .ThenBy(m => m.User.FullName)
            .ToListAsync(cancellationToken);

        return members.Select(m => new CompanyMemberResponse(
            m.Id,
            m.UserId,
            m.User.Email,
            m.User.FullName,
            m.User.PhoneNumber,
            m.Role.ToString(),
            m.IsPrimary,
            m.IsActive,
            m.JoinedAtUtc,
            DealZone.Application.Auth.DTOs.AvatarUrl.FromKey(m.User.AvatarKey))).ToList();
    }

    public async Task<CompanyMemberResponse> AddCompanyMemberAsync(AddCompanyMemberRequest request, CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.Id;
        if (!userId.HasValue)
        {
            throw new UnauthorizedException("User is not authenticated.");
        }

        var callerMember = await _context.CompanyMembers
            .FirstOrDefaultAsync(m => m.UserId == userId.Value && m.IsActive, cancellationToken);

        if (callerMember == null)
        {
            throw new NotFoundException("No active company found for the current user.");
        }

        if (callerMember.Role != CompanyRole.Owner && callerMember.Role != CompanyRole.Admin)
        {
            throw new ForbiddenException("Only company Owners or Admins are authorized to manage company members.");
        }

        if (callerMember.Role == CompanyRole.Admin && request.Role == CompanyRole.Owner)
        {
            throw new ForbiddenException("Admins cannot assign the Owner role.");
        }

        var emailNormalized = request.Email.Trim().ToLowerInvariant();
        var targetUser = await _context.Users
            .FirstOrDefaultAsync(u => u.Email.ToLower() == emailNormalized, cancellationToken);

        if (targetUser == null)
        {
            throw new NotFoundException("User with specified email was not found. The user must register an account first.");
        }

        if (targetUser.IsSystemAdmin)
        {
            throw new ForbiddenException("System administrators cannot be added as company members.");
        }

        var existingActive = await _context.CompanyMembers
            .AnyAsync(m => m.UserId == targetUser.Id && m.IsActive, cancellationToken);

        if (existingActive)
        {
            throw new ConflictException("User already belongs to an active company.");
        }

        var memberRecord = await _context.CompanyMembers
            .FirstOrDefaultAsync(m => m.CompanyId == callerMember.CompanyId && m.UserId == targetUser.Id, cancellationToken);

        if (memberRecord != null)
        {
            memberRecord.IsActive = true;
            memberRecord.Role = request.Role;
            memberRecord.JoinedAtUtc = _dateTimeProvider.UtcNow;
        }
        else
        {
            memberRecord = new CompanyMember
            {
                CompanyId = callerMember.CompanyId,
                UserId = targetUser.Id,
                Role = request.Role,
                IsPrimary = false,
                IsActive = true,
                JoinedAtUtc = _dateTimeProvider.UtcNow
            };
            _context.CompanyMembers.Add(memberRecord);
        }

        await _context.SaveChangesAsync(cancellationToken);

        return new CompanyMemberResponse(
            memberRecord.Id,
            targetUser.Id,
            targetUser.Email,
            targetUser.FullName,
            targetUser.PhoneNumber,
            memberRecord.Role.ToString(),
            memberRecord.IsPrimary,
            memberRecord.IsActive,
            memberRecord.JoinedAtUtc,
            DealZone.Application.Auth.DTOs.AvatarUrl.FromKey(targetUser.AvatarKey));
    }

    public async Task<CompanyMemberResponse> UpdateCompanyMemberRoleAsync(Guid targetUserId, UpdateCompanyMemberRoleRequest request, CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.Id;
        if (!userId.HasValue)
        {
            throw new UnauthorizedException("User is not authenticated.");
        }

        var callerMember = await _context.CompanyMembers
            .FirstOrDefaultAsync(m => m.UserId == userId.Value && m.IsActive, cancellationToken);

        if (callerMember == null)
        {
            throw new NotFoundException("No active company found for the current user.");
        }

        if (callerMember.Role != CompanyRole.Owner && callerMember.Role != CompanyRole.Admin)
        {
            throw new ForbiddenException("Only company Owners or Admins are authorized to manage member roles.");
        }

        var targetMember = await _context.CompanyMembers
            .Include(m => m.User)
            .FirstOrDefaultAsync(m => m.CompanyId == callerMember.CompanyId && m.UserId == targetUserId && m.IsActive, cancellationToken);

        if (targetMember == null)
        {
            throw new NotFoundException("Company member not found.");
        }

        if (callerMember.Role == CompanyRole.Admin)
        {
            if (targetMember.Role == CompanyRole.Owner)
            {
                throw new ForbiddenException("Admins cannot modify the role of an Owner.");
            }
            if (request.Role == CompanyRole.Owner)
            {
                throw new ForbiddenException("Admins cannot assign the Owner role.");
            }
        }

        if (targetMember.Role == CompanyRole.Owner && request.Role != CompanyRole.Owner)
        {
            var ownerCount = await _context.CompanyMembers
                .CountAsync(m => m.CompanyId == callerMember.CompanyId && m.Role == CompanyRole.Owner && m.IsActive, cancellationToken);

            if (ownerCount <= 1)
            {
                throw new DomainException("Cannot demote the only Owner of the company. A company must retain at least one Owner.");
            }
        }

        targetMember.Role = request.Role;
        await _context.SaveChangesAsync(cancellationToken);

        return new CompanyMemberResponse(
            targetMember.Id,
            targetMember.UserId,
            targetMember.User.Email,
            targetMember.User.FullName,
            targetMember.User.PhoneNumber,
            targetMember.Role.ToString(),
            targetMember.IsPrimary,
            targetMember.IsActive,
            targetMember.JoinedAtUtc,
            DealZone.Application.Auth.DTOs.AvatarUrl.FromKey(targetMember.User.AvatarKey));
    }

    public async Task RemoveCompanyMemberAsync(Guid targetUserId, CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.Id;
        if (!userId.HasValue)
        {
            throw new UnauthorizedException("User is not authenticated.");
        }

        var callerMember = await _context.CompanyMembers
            .FirstOrDefaultAsync(m => m.UserId == userId.Value && m.IsActive, cancellationToken);

        if (callerMember == null)
        {
            throw new NotFoundException("No active company found for the current user.");
        }

        if (callerMember.Role != CompanyRole.Owner && callerMember.Role != CompanyRole.Admin)
        {
            throw new ForbiddenException("Only company Owners or Admins are authorized to remove company members.");
        }

        var targetMember = await _context.CompanyMembers
            .FirstOrDefaultAsync(m => m.CompanyId == callerMember.CompanyId && m.UserId == targetUserId && m.IsActive, cancellationToken);

        if (targetMember == null)
        {
            throw new NotFoundException("Company member not found.");
        }

        if (callerMember.Role == CompanyRole.Admin && targetMember.Role == CompanyRole.Owner)
        {
            throw new ForbiddenException("Admins cannot remove a company Owner.");
        }

        if (targetMember.Role == CompanyRole.Owner)
        {
            var ownerCount = await _context.CompanyMembers
                .CountAsync(m => m.CompanyId == callerMember.CompanyId && m.Role == CompanyRole.Owner && m.IsActive, cancellationToken);

            if (ownerCount <= 1)
            {
                throw new DomainException("Cannot remove the only Owner of the company. A company must always retain at least one Owner.");
            }
        }

        targetMember.IsActive = false;
        targetMember.IsPrimary = false;

        await _context.SaveChangesAsync(cancellationToken);
    }

    // ─── Phase B: Supplier Directory & Public Company Profile ────────────────

    public async Task<PagedResult<PublicSupplierSummaryResponse>> GetPublicSuppliersAsync(CompanyDirectoryFilter filter, CancellationToken cancellationToken = default)
    {
        var query = _context.Companies
            .AsNoTracking()
            .Where(c => !c.IsDeleted && c.IsActive && c.VerificationStatus == CompanyVerificationStatus.Approved &&
                        c.CompanyType == CompanyType.Supplier);

        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var search = filter.Search.Trim().ToLower();
            query = query.Where(c => c.TradeName.ToLower().Contains(search) ||
                                     (c.Description != null && c.Description.ToLower().Contains(search)));
        }

        if (!string.IsNullOrWhiteSpace(filter.IndustrySector))
        {
            var sector = filter.IndustrySector.Trim();
            query = query.Where(c => c.IndustrySector == sector);
        }

        // A-06: one rule (SectorGate). Suppliers of a closed sector are not listed, and asking for a closed sector gives nothing.
        var sectorKeywords = await SectorGate.KeywordsAsync(_context, _routing, cancellationToken);
        if (sectorKeywords.AnyClosed)
        {
            query = query.Where(SectorGate.NotInClosedSector(sectorKeywords));
        }

        if (!string.IsNullOrWhiteSpace(filter.Sector))
        {
            var closedRoot = await _context.MaterialCategories.AsNoTracking()
                .AnyAsync(c => c.ParentCategoryId == null && !c.IsOpen && c.Code == filter.Sector.Trim(), cancellationToken);
            var words = closedRoot ? [] : SectorGate.KeywordsOf(_routing, filter.Sector);
            query = words.Count == 0 ? query.Where(c => false) : query.Where(SectorGate.DeclaresAny(words));
        }

        if (!string.IsNullOrWhiteSpace(filter.City))
        {
            var city = filter.City.Trim();
            query = query.Where(c => c.City == city);
        }

        if (!string.IsNullOrWhiteSpace(filter.Governorate))
        {
            var gov = filter.Governorate.Trim();
            var canonical = EgyptGovernorates.NormalizeToCanonicalArabic(gov);
            var engMatch = EgyptGovernorates.All.FirstOrDefault(g => g.NameAr == canonical || g.NameEn.Equals(gov, StringComparison.OrdinalIgnoreCase))?.NameEn;
            var govCode = await GovernorateCodes.ResolveAsync(_context, gov, cancellationToken);
            query = query.Where(c => (govCode != null && c.GovernorateCode == govCode) || c.Governorate == gov || (canonical != null && c.Governorate == canonical) || (engMatch != null && c.Governorate == engMatch));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var pageNumber = filter.PageNumber < 1 ? 1 : filter.PageNumber;
        var pageSize = filter.PageSize < 1 ? 12 : (filter.PageSize > 50 ? 50 : filter.PageSize);

        var companies = await query
            .OrderBy(c => c.TradeName)
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        var companyIds = companies.Select(c => c.Id).ToList();

        var reviewStats = await _context.Reviews
            .AsNoTracking()
            .Where(r => companyIds.Contains(r.TargetCompanyId) && !r.IsDeleted)
            .GroupBy(r => r.TargetCompanyId)
            .Select(g => new
            {
                CompanyId = g.Key,
                Count = g.Count(),
                Avg = g.Average(r => (decimal)r.Rating)
            })
            .ToDictionaryAsync(x => x.CompanyId, x => (x.Count, x.Avg), cancellationToken);

        var invoicesById = await SupplierInvoicesResolver.ResolveAsync(_context, companies, cancellationToken);
        var dtos = companies.Select(c =>
        {
            reviewStats.TryGetValue(c.Id, out var stats);
            return new PublicSupplierSummaryResponse(
                c.Id,
                c.TradeName,
                null,
                c.IndustrySector,
                c.City,
                c.Governorate,
                c.Description,
                // P2 L-03: the website is contact data; in the directory only the company itself / admins see it.
                ContactVisibility.CanSeeCompanyContact(_currentCompany.CompanyId, c.Id, _currentCompany.IsSystemAdmin, deal: null) ? c.Website : null,
                c.CompanyType.ToString(),
                true,
                stats.Count > 0 ? Math.Round(stats.Avg, 1) : null,
                stats.Count,
                ProfileOf(c, _dateTimeProvider.UtcNow, invoicesById.GetValueOrDefault(c.Id))
            );
        }).ToList();

        return PagedResult<PublicSupplierSummaryResponse>.Create(dtos, pageNumber, pageSize, totalCount);
    }

    /// <summary>
    /// P2 L-03: contact data of <paramref name="ownerCompanyId"/> (the website included) goes through the single
    /// ContactVisibility rule: the company itself, admins, or the other party of a confirmed purchase order.
    /// </summary>
    private async Task<bool> CanSeeContactAsync(Guid ownerCompanyId, CancellationToken cancellationToken)
    {
        var viewer = _currentCompany.CompanyId;
        if (ContactVisibility.CanSeeCompanyContact(viewer, ownerCompanyId, _currentCompany.IsSystemAdmin, deal: null))
            return true;
        if (!viewer.HasValue)
            return false;

        var deals = await _context.Deals
            .AsNoTracking()
            .Where(d => d.ConfirmedByBuyerAtUtc != null && d.ConfirmedBySupplierAtUtc != null
                && ((d.BuyerCompanyId == viewer.Value && d.SupplierCompanyId == ownerCompanyId)
                    || (d.SupplierCompanyId == viewer.Value && d.BuyerCompanyId == ownerCompanyId)))
            .ToListAsync(cancellationToken);
        return deals.Any(ContactVisibility.IsDealConfirmed);
    }

    public async Task<PublicCompanyProfileResponse> GetPublicCompanyProfileAsync(Guid companyId, CancellationToken cancellationToken = default)
    {
        var company = await _context.Companies
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == companyId && !c.IsDeleted && c.IsActive && c.VerificationStatus == CompanyVerificationStatus.Approved, cancellationToken);

        if (company == null)
        {
            throw new NotFoundException("Company not found or not eligible for public profile display.");
        }

        // A-06: no profile access for a supplier of a closed sector (the company itself and admins still see it).
        if (company.CompanyType == CompanyType.Supplier && !_currentCompany.IsSystemAdmin && _currentCompany.CompanyId != company.Id)
        {
            var sectorKeywords = await SectorGate.KeywordsAsync(_context, _routing, cancellationToken);
            if (sectorKeywords.IsInClosedSector(company.IndustrySector))
            {
                throw new NotFoundException("Company not found or not eligible for public profile display.");
            }
        }

        if (company.CompanyType == CompanyType.Buyer)
        {
            var isEligibleViewer = _currentCompany.IsSystemAdmin ||
                (_currentCompany.IsAuthenticated &&
                 _currentCompany.IsSupplier &&
                 _currentCompany.VerificationStatus == CompanyVerificationStatus.Approved &&
                 _currentCompany.IsCompanyActive &&
                 !_currentCompany.IsCompanyDeleted);

            if (!isEligibleViewer)
            {
                throw new NotFoundException("Company not found or not eligible for public profile display.");
            }
        }

        var reviewCount = await _context.Reviews
            .AsNoTracking()
            .CountAsync(r => r.TargetCompanyId == companyId && !r.IsDeleted, cancellationToken);

        var avgRating = reviewCount > 0
            ? await _context.Reviews
                .AsNoTracking()
                .Where(r => r.TargetCompanyId == companyId && !r.IsDeleted)
                .AverageAsync(r => (decimal)r.Rating, cancellationToken)
            : (decimal?)null;

        var publishedRfqCount = await _context.Rfqs
            .AsNoTracking()
            .CountAsync(r => r.BuyerCompanyId == companyId && !r.IsDeleted && r.Status == Domain.Rfqs.RfqStatus.Published, cancellationToken);

        var completedDealCount = await _context.Deals
            .AsNoTracking()
            .CountAsync(d => (d.BuyerCompanyId == companyId || d.SupplierCompanyId == companyId) && (d.Status == Domain.Deals.OrderStatus.Completed || d.Status == Domain.Deals.OrderStatus.Rated), cancellationToken);

        var disputes = await DisputeStatsAsync(companyId, cancellationToken);

        int activeProductCount = 0;
        List<string>? sectorsSourced = null;
        List<PublicRfqSummaryDto>? openPublicRfqs = null;

        if (company.CompanyType == CompanyType.Supplier)
        {
            var closedForProducts = await SectorGate.ClosedCategoryIdsAsync(_context, cancellationToken);
            activeProductCount = await _context.CatalogProducts
                .AsNoTracking()
                .CountAsync(p => p.SupplierCompanyId == companyId && p.IsActive && !p.IsArchived
                                 && !closedForProducts.Contains(p.CategoryId), cancellationToken);
        }
        else if (company.CompanyType == CompanyType.Buyer)
        {
            sectorsSourced = await _context.Rfqs
                .AsNoTracking()
                .Where(r => r.BuyerCompanyId == companyId && !r.IsDeleted && r.TargetCategory != null)
                .Select(r => r.TargetCategory!.NameEn)
                .Distinct()
                .ToListAsync(cancellationToken);

            var now = _dateTimeProvider.UtcNow;
            openPublicRfqs = await _context.Rfqs
                .AsNoTracking()
                .Where(r => r.BuyerCompanyId == companyId &&
                            !r.IsDeleted &&
                            r.Status == Domain.Rfqs.RfqStatus.Published &&
                            r.TargetSupplierCompanyId == null &&
                            !(r.ClosedSectorDemand && r.DemandConfirmedAtUtc == null) &&
                            r.ClosingDateUtc > now)
                .OrderByDescending(r => r.CreatedAtUtc)
                .Select(r => new PublicRfqSummaryDto(
                    r.Id,
                    r.RfqNumber,
                    r.Title,
                    r.TargetCategory != null ? r.TargetCategory.NameEn : null,
                    r.Items.Count,
                    r.ClosingDateUtc,
                    r.CreatedAtUtc))
                .ToListAsync(cancellationToken);
        }

        return new PublicCompanyProfileResponse(
            company.Id,
            company.TradeName,
            _currentCompany.IsSystemAdmin || _currentCompany.CompanyId == company.Id ? company.LegalName : null,
            company.IndustrySector,
            company.City,
            company.Governorate,
            company.Description,
            await CanSeeContactAsync(company.Id, cancellationToken) ? company.Website : null,
            company.CompanyType.ToString(),
            true,
            company.VerificationStatus.ToString(),
            avgRating.HasValue ? Math.Round(avgRating.Value, 1) : null,
            reviewCount,
            company.CreatedAtUtc,
            publishedRfqCount,
            completedDealCount,
            activeProductCount,
            sectorsSourced,
            openPublicRfqs,
            ProfileOf(company, _dateTimeProvider.UtcNow,
                (await SupplierInvoicesResolver.ResolveAsync(_context, [company], cancellationToken)).GetValueOrDefault(company.Id)),
            disputes
        );
    }

    /// <summary>Resolved disputes of the company's deals, split by the admin's recorded side. Never changes ratings.</summary>
    private async Task<CompanyDisputeStats> DisputeStatsAsync(Guid companyId, CancellationToken cancellationToken)
    {
        var rows = await _context.DealDisputes
            .AsNoTracking()
            .Where(d => d.Status == Domain.Deals.DisputeStatus.Resolved &&
                        (d.Deal.BuyerCompanyId == companyId || d.Deal.SupplierCompanyId == companyId))
            .Select(d => new { d.OpenedByCompanyId, d.ResolutionFavor })
            .ToListAsync(cancellationToken);

        int inFavor = 0, against = 0, neutral = 0;
        foreach (var r in rows)
        {
            var opener = r.OpenedByCompanyId == companyId;
            switch (r.ResolutionFavor)
            {
                case Domain.Deals.DisputeFavor.Opener: if (opener) inFavor++; else against++; break;
                case Domain.Deals.DisputeFavor.OtherParty: if (opener) against++; else inFavor++; break;
                default: neutral++; break;
            }
        }
        return new CompanyDisputeStats(inFavor, against, neutral);
    }

    private CompanyResponse ToResponse(Company c) => new(
        c.Id, c.LegalName, c.TradeName, c.IndustrySector, c.City, c.Governorate, c.Description, c.Website,
        c.VerificationStatus.ToString(), c.CanPerformCommercialActivities, c.CreatedAtUtc, c.CompanyType.ToString(),
        ProfileOf(c, _dateTimeProvider.UtcNow), c.SectorId, c.NotifyOnSectorOpen);

    /// <summary>Item 14: level badge only while approved; MOQ, invoices and years active as the supplier stated (invoices derived from the tax card or the field visit).</summary>
    internal static SupplierProfileInfo ProfileOf(Company c, DateTimeOffset now, (bool? Value, string? Source)? invoices = null)
    {
        var inv = invoices ?? SupplierProfileRules.ResolveIssuesInvoices(false, null, c.IssuesInvoices);
        return new(
        c.VerificationStatus == CompanyVerificationStatus.Approved && c.VerificationLevel != VerificationLevel.None ? c.VerificationLevel.ToString() : null,
        c.MinimumOrder,
        inv.Value,
        SupplierProfileRules.YearsActive(c.EstablishedYear, now),
        c.EstablishedYear,
        inv.Source);
    }
}

