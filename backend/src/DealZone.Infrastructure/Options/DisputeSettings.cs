namespace DealZone.Infrastructure.Options;

/// <summary>Dispute limits, kept in configuration (section "Disputes"). File type and size follow the receipt rules.</summary>
public class DisputeSettings
{
    public const string SectionName = "Disputes";

    /// <summary>Evidence files each company may add to one dispute.</summary>
    public int MaxEvidencePerCompany { get; set; } = 5;

    public int EffectiveMaxEvidencePerCompany => Math.Max(1, MaxEvidencePerCompany);
}
