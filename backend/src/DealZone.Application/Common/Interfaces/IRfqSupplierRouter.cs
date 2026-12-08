namespace DealZone.Application.Common.Interfaces;

/// <summary>Picks the verified suppliers an open RFQ is routed to.</summary>
public interface IRfqSupplierRouter
{
    /// <summary>
    /// Returns supplier company ids, closest match first: suppliers listing products in the RFQ
    /// exact categories, then suppliers in the same sector. Capped by configuration.
    /// </summary>
    Task<IReadOnlyList<Guid>> SelectSuppliersAsync(Guid rfqId, CancellationToken cancellationToken = default);
}
