using DealZone.Application.Companies.DTOs;

namespace DealZone.Application.Common.Interfaces;

/// <summary>Supplier industry sectors that may be shown to users.</summary>
public interface IIndustrySectorCatalog
{
    IReadOnlyList<IndustrySectorResponse> GetVisible();
}
