namespace DealZone.Application.Admin.DTOs;

public record PlatformOverviewKpiDto(
    int TotalCompanies,
    int VerifiedCompanies,
    int PendingCompanies,
    int ChangesRequiredCompanies,
    int RejectedCompanies,
    int BuyerCompaniesCount,
    int SupplierCompaniesCount,
    int TotalRfqs,
    int OpenRfqs,
    int ClosedRfqs,
    int DraftRfqs,
    int TotalOffers,
    int SubmittedOffers,
    int AcceptedOffers,
    int RejectedOffers,
    int TotalDeals,
    int AwaitingConfirmationDeals,
    int ConfirmedDeals,
    int InProgressDeals,
    int CompletedDeals,
    int CancelledDeals,
    int DisputedDeals,
    decimal TotalTradedVolumeEgp,
    int TotalDisputes,
    int OpenDisputes,
    int ResolvedDisputes);

public record SectorDistributionDto(
    string Sector,
    int CompanyCount,
    int RfqCount);

/// <param name="Period">Invariant "yyyy-MM" key (was an English "MMM yyyy" label before P2 T-08).</param>
/// <param name="PeriodStartUtc">First day of the month (UTC). The frontend formats the month name by language.</param>
public record ActivityTimelineDto(
    string Period,
    int NewCompanies,
    int NewRfqs,
    int NewDeals,
    decimal TradedVolume,
    DateTimeOffset PeriodStartUtc);

public record AdminAnalyticsResponse(
    PlatformOverviewKpiDto Kpis,
    IReadOnlyList<SectorDistributionDto> Sectors,
    IReadOnlyList<ActivityTimelineDto> Activity,
    DateTimeOffset GeneratedAtUtc);
