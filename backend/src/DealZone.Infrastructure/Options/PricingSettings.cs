namespace DealZone.Infrastructure.Options;

public class PricingSettings
{
    public const string SectionName = "PricingSettings";
    /// <summary>Default VAT rate (a fraction) used on the commission when the admin has not set one. Applies only if the company is VAT-registered.</summary>
    public decimal VatRate { get; set; } = 0.14m;

    /// <summary>
    /// VAT added to the goods price of a direct order (a fraction). 0 = none: the buyer pays exactly the price the supplier set,
    /// the same as a deal that came from a quote. Any tax on the goods is the supplier's, inside the price.
    /// </summary>
    public decimal DirectOrderVatRate { get; set; } = 0m;
}
