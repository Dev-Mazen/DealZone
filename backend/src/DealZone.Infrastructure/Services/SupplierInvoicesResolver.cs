using DealZone.Domain.Companies;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// Reads the evidence behind "issues invoices" for a batch of companies (approved tax card, field-visit Invoices point)
/// and applies <see cref="SupplierProfileRules.ResolveIssuesInvoices"/>. No stored copy, so it can never go stale.
/// </summary>
internal static class SupplierInvoicesResolver
{
    public static async Task<Dictionary<Guid, (bool? Value, string? Source)>> ResolveAsync(
        DealZoneDbContext context, IReadOnlyCollection<Company> companies, CancellationToken ct)
    {
        var result = new Dictionary<Guid, (bool?, string?)>();
        if (companies.Count == 0) return result;
        var ids = companies.Select(c => c.Id).ToList();

        var taxCardApproved = (await context.VerificationDocuments.AsNoTracking()
                .Where(d => ids.Contains(d.CompanyId) && d.DocumentType == VerificationDocumentType.TaxCard
                            && d.Status == VerificationDocumentStatus.Approved)
                .Select(d => d.CompanyId).Distinct().ToListAsync(ct))
            .ToHashSet();

        // The latest passed Invoices check of the company ("yes" / "no").
        var checks = await context.SupplierFieldVisitChecks.AsNoTracking()
            .Where(k => ids.Contains(k.Visit.CompanyId) && k.Point == FieldVisitPoint.Invoices && k.Passed && k.Value != null)
            .Select(k => new { k.Visit.CompanyId, k.Value, k.CheckedAtUtc })
            .ToListAsync(ct);
        var visitAnswer = checks.GroupBy(k => k.CompanyId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(k => k.CheckedAtUtc).First().Value);

        foreach (var c in companies)
        {
            bool? answer = visitAnswer.TryGetValue(c.Id, out var v) ? v == "yes" ? true : v == "no" ? false : null : null;
            result[c.Id] = SupplierProfileRules.ResolveIssuesInvoices(taxCardApproved.Contains(c.Id), answer, c.IssuesInvoices);
        }
        return result;
    }
}
