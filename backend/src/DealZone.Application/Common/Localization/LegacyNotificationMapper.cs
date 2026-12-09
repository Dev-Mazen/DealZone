using System.Text.RegularExpressions;

namespace DealZone.Application.Common.Localization;

/// <summary>
/// Turns an old hard-coded notification (fixed title + formatted message) into a template key plus arguments,
/// by matching the exact text the code used to write. Used for (1) every legacy call site at write time and
/// (2) the one-off backfill of stored rows. Anything that does not match returns null and keeps its original text.
/// </summary>
public static class LegacyNotificationMapper
{
    private sealed record Rule(string Key, string Title, Regex Message);

    private static Regex R(string pattern) =>
        new("^" + pattern + "$", RegexOptions.Compiled | RegexOptions.Singleline | RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(200));

    private const string Num = @"(?<number>\S+)";
    private const string Co = @"(?<company>.+?)";

    private static readonly Rule[] Rules =
    [
        new("notif.legacy.verificationApproved", "Company Verification Approved", R($"Your company '{Co}' has been verified and approved on DealZone\\.")),
        new("notif.legacy.verificationRejected", "Company Verification Rejected", R($"Your company '{Co}' verification was rejected\\. Reason: (?<reason>.*)")),
        new("notif.legacy.verificationChanges", "Company Verification Changes Requested", R($"Changes are required for your company '{Co}' verification\\. Reason: (?<reason>.*)")),
        new("notif.legacy.verificationSubmitted", "Verification Application Submitted", R($"Verification documents for '{Co}' were submitted and are now under review\\.")),
        new("notif.legacy.dealConfirmed", "Deal Confirmed", R($"Deal {Num} has been mutually confirmed by both parties and is ready for fulfillment\\.")),
        new("notif.legacy.dealConfirmationReceived", "Deal Confirmation Received", R($"The (?<role>\\w+) has confirmed Deal {Num}\\. Please review and confirm the deal\\.")),
        new("notif.legacy.dealCompleted", "Deal Completed", R($"Deal {Num} has been marked Completed\\.")),
        new("notif.legacy.dealCancelled", "Deal Cancelled", R($"Deal {Num} was cancelled\\. Reason: (?<reason>.*)")),
        new("notif.legacy.dealCancellationRequested", "Deal Cancellation Requested", R($"Cancellation was requested for Deal {Num}\\. Reason: (?<reason>.*)")),
        new("notif.legacy.disputeOpened", "Dispute Opened", R($"A formal dispute was opened on Deal {Num}\\. Category: (?<category>.*)")),
        new("notif.legacy.disputeResolved", "Dispute Resolved", R($"Dispute on Deal {Num} has been resolved by platform admins\\. Resolution: (?<resolution>.*)\\.")),
        new("notif.legacy.negoNew", "عرض سعر جديد في انتظار ردك", R($"قدّمت شركة '{Co}' عرض سعر جديد بشأن منتجك '(?<product>.+?)' بسعر (?<price>[\\d,٬.٫٠-٩]+) ج\\.م\\.")),
        new("notif.legacy.negoCounter", "ردّ على التفاوض", R($"قدّمت شركة '{Co}' عرضاً معدّلاً بسعر (?<price>[\\d,٬.٫٠-٩]+) ج\\.م\\.")),
        new("notif.legacy.negoAccepted", "تم قبول عرض السعر — صفقة جديدة", R($"تم إنشاء صفقة جديدة {Num} بقيمة (?<value>[\\d,٬.٫٠-٩]+) ج\\.م\\.")),
        new("notif.legacy.negoRejected", "تم رفض عرض السعر", R($"رفضت شركة '{Co}' عرض السعر بشأن منتج '(?<product>.+?)'\\.")),
        new("notif.legacy.offerReceived", "New Offer Received", R($"Supplier '{Co}' submitted offer (?<offer>\\S+) for RFQ (?<rfq>\\S+)\\.")),
        new("notif.legacy.offerRevision", "Offer Revision Received", R($"Supplier '{Co}' submitted revision (?<rev>\\d+) \\((?<offer>[^)]+)\\) for RFQ (?<rfq>\\S+)\\.")),
        new("notif.legacy.offerAccepted", "Offer Accepted", R($"Your offer (?<offer>\\S+) for RFQ (?<rfq>\\S+) has been accepted! Deal {Num} has been created\\.")),
        new("notif.legacy.dealCreated", "Deal Created", R($"Deal {Num} was created for RFQ (?<rfq>\\S+) and is awaiting mutual confirmation\\.")),
        new("notif.legacy.offerNotAccepted", "Offer Not Accepted", R(@"Your offer (?<offer>\S+) for RFQ (?<rfq>\S+) was not accepted\.")),
        new("notif.legacy.offerRejected", "Offer Rejected", R(@"Your offer (?<offer>\S+) for RFQ (?<rfq>\S+) was rejected\. Reason: (?<reason>.*)")),
        new("notif.legacy.offerWithdrawn", "Offer Withdrawn", R($"Supplier '{Co}' has withdrawn offer (?<offer>\\S+) for RFQ '(?<rfq>.+?)'\\.")),
        new("notif.legacy.offerExpired", "Offer Expired", R(@"Your offer (?<offer>\S+) for RFQ (?<rfq>\S+) has expired due to validity period end\.")),
        new("notif.legacy.reviewReceived", "Review Received", R($"Your company received a (?<rating>\\d+)-star review for Deal {Num}\\.")),
        new("notif.legacy.rfqClosed", "RFQ Closed", R(@"RFQ '(?<title>.+?)' \((?<number>[^)]+)\) has been closed\.")),
        new("notif.legacy.rfqCancelled", "RFQ Cancelled", R(@"RFQ '(?<title>.+?)' \((?<number>[^)]+)\) has been cancelled by the buyer\.")),
        new("notif.legacy.shipmentCreated", "Shipment Created", R($"A shipment \\((?<shipment>[^)]+)\\) has been created for Deal {Num}\\.")),
        new("notif.legacy.shipmentTracking", "Shipment Tracking Updated", R($"Tracking information updated for shipment (?<shipment>\\S+) on Deal {Num}\\.")),
        new("notif.legacy.shipmentStatus", "Shipment Status Updated", R($"Shipment (?<shipment>\\S+) for Deal {Num} status updated to (?<status>.+?)\\.")),
    ];

    /// <summary>Argument name → i18n key prefix, for values that are enum names written by the old code.</summary>
    private static readonly Dictionary<string, string> EnumArgs = new(StringComparer.Ordinal)
    {
        ["role"] = "legacy.role.",
        ["status"] = "legacy.shipmentStatus.",
        ["category"] = "legacy.disputeCategory.",
        ["resolution"] = "legacy.disputeResolution.",
    };

    public static LocalizedText? TryMap(string? title, string? message)
    {
        if (string.IsNullOrEmpty(title) || string.IsNullOrEmpty(message)) return null;
        foreach (var rule in Rules)
        {
            if (!string.Equals(rule.Title, title, StringComparison.Ordinal)) continue;
            Match m;
            try { m = rule.Message.Match(message); } catch (RegexMatchTimeoutException) { continue; }
            if (!m.Success) continue;

            var args = new Dictionary<string, string>();
            foreach (Group g in m.Groups)
            {
                if (!g.Success || int.TryParse(g.Name, out _)) continue;
                var value = g.Value;
                if (EnumArgs.TryGetValue(g.Name, out var prefix) && BackendText.Has(prefix + value))
                    value = "@" + prefix + value;
                args[g.Name] = value;
            }
            return new LocalizedText(rule.Key, args);
        }
        return null;
    }
}
