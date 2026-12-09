namespace DealZone.Application.Common.Privacy;

/// <summary>
/// P2 S-01: personal data is masked before it reaches a log (Data Protection Law 151/2020: collect and keep only what is needed).
/// The mask keeps enough to tell two addresses apart while debugging, never the full address.
/// </summary>
public static class LogMask
{
    /// <summary><c>mona.ali@example.com</c> → <c>m***@example.com</c>. Anything that is not an address becomes <c>***</c>.</summary>
    public static string Email(string? email)
    {
        if (string.IsNullOrWhiteSpace(email)) return "***";
        var value = email.Trim();
        var at = value.LastIndexOf('@');
        if (at <= 0 || at == value.Length - 1) return "***";
        return $"{value[0]}***{value[at..]}";
    }
}
