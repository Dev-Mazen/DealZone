using DealZone.Application.Offers.DTOs;
using DealZone.Application.Purchasing.Validators;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Offers;
using FluentValidation;

namespace DealZone.Application.Offers.Validators;

public class CreateOfferItemRequestValidator : AbstractValidator<CreateOfferItemRequest>
{
    public CreateOfferItemRequestValidator()
    {
        RuleFor(x => x.RfqItemId)
            .NotEmpty().WithMessage("RFQ item ID is required.");

        RuleFor(x => x.UnitPrice)
            .GreaterThan(0).WithMessage("Unit price must be greater than zero.")
            .Must(QuoteRules.HasAtMostTwoDecimals).WithMessage("Unit price can have at most 2 decimal places.").WithErrorCode(ErrorCodes.QuotePriceDecimals);

        RuleFor(x => x.OfferedQuantity)
            .GreaterThan(0).WithMessage("Offered quantity must be greater than zero.");

        RuleFor(x => x.MaterialSpecifications)
            .MaximumLength(1500).WithMessage("Material specifications must not exceed 1500 characters.");

        RuleFor(x => x.Notes).ApplyNoteRules();
        RuleFor(x => x.MaterialSpecifications)
            .Must(s => !NegotiationNote.ContainsContactInfo(s)).WithMessage(NegotiationNote.ContactInfoMessage).WithErrorCode(ErrorCodes.NegotiationNoteContact);

        RuleFor(x => x.AlternativeSpecValues)
            .Must((x, v) => QuoteRules.AlternativeError(x.IsAlternative, v) is null)
            .WithMessage("Say which spec values you changed (a short value for each).").WithErrorCode(ErrorCodes.OfferAlternativeInvalid);
    }
}

public class CreateOfferRequestValidator : AbstractValidator<CreateOfferRequest>
{
    public CreateOfferRequestValidator()
    {
        RuleFor(x => x.DeliveryLeadTimeDays)
            .GreaterThan(0).WithMessage("Delivery lead time must be at least 1 day.");

        RuleFor(x => x.PaymentTerms)
            .MaximumLength(250).WithMessage("Payment terms must not exceed 250 characters.")
            .Must(s => !NegotiationNote.ContainsContactInfo(s)).WithMessage(NegotiationNote.ContactInfoMessage).WithErrorCode(ErrorCodes.NegotiationNoteContact);

        RuleFor(x => x.ValidityDateUtc)
            .GreaterThan(DateTimeOffset.UtcNow.AddMinutes(5))
            .WithMessage("Offer validity date must be in the future.");

        RuleFor(x => x.Currency)
            .MaximumLength(3).WithMessage("Currency code must not exceed 3 characters.");

        RuleFor(x => x.Notes).ApplyNoteRules();

        RuleFor(x => x.DepositPercent)
            .Must(QuoteRules.IsValidDeposit).WithMessage(QuoteRules.DepositMessage).WithErrorCode(ErrorCodes.QuoteDepositInvalid);

        RuleFor(x => x.BalanceDueDays)
            .Must(QuoteRules.IsValidBalanceDays).WithMessage(QuoteRules.BalanceMessage).WithErrorCode(ErrorCodes.QuoteBalanceInvalid);

        RuleFor(x => x.DeliveryScope)
            .Must(QuoteRules.IsValidScope).WithMessage("Choose where you deliver.").WithErrorCode(ErrorCodes.QuoteDeliveryScopeRequired);

        RuleFor(x => x.DeliveryGovernorateCodes)
            .Must(c => c is { Count: > 0 }).WithMessage("Choose at least one governorate you deliver to.").WithErrorCode(ErrorCodes.QuoteDeliveryGovernoratesRequired)
            .When(x => QuoteRules.ParseScope(x.DeliveryScope) == Domain.Offers.DeliveryScope.SelectedGovernorates);

        RuleFor(x => x.DeliveryCost)
            .Must(QuoteRules.IsValidDeliveryCost).WithMessage("Enter the delivery cost (0 if included), with at most 2 decimals.").WithErrorCode(ErrorCodes.QuoteDeliveryCostInvalid)
            .When(x => QuoteRules.ParseScope(x.DeliveryScope) is Domain.Offers.DeliveryScope.SelectedGovernorates or Domain.Offers.DeliveryScope.AllEgypt);

        RuleFor(x => x.Items)
            .NotEmpty().WithMessage("At least one offer line item is required.");

        RuleForEach(x => x.Items).SetValidator(new CreateOfferItemRequestValidator());
    }
}

public class ReviseOfferRequestValidator : AbstractValidator<ReviseOfferRequest>
{
    public ReviseOfferRequestValidator()
    {
        RuleFor(x => x.DeliveryLeadTimeDays)
            .GreaterThan(0).WithMessage("Delivery lead time must be at least 1 day.");

        RuleFor(x => x.PaymentTerms)
            .MaximumLength(250).WithMessage("Payment terms must not exceed 250 characters.")
            .Must(s => !NegotiationNote.ContainsContactInfo(s)).WithMessage(NegotiationNote.ContactInfoMessage).WithErrorCode(ErrorCodes.NegotiationNoteContact);

        RuleFor(x => x.ValidityDateUtc)
            .GreaterThan(DateTimeOffset.UtcNow.AddMinutes(5))
            .WithMessage("Offer validity date must be in the future.");

        RuleFor(x => x.Currency)
            .MaximumLength(3).WithMessage("Currency code must not exceed 3 characters.");

        RuleFor(x => x.Notes).ApplyNoteRules();

        RuleFor(x => x.DepositPercent)
            .Must(QuoteRules.IsValidDeposit).WithMessage(QuoteRules.DepositMessage).WithErrorCode(ErrorCodes.QuoteDepositInvalid);

        RuleFor(x => x.BalanceDueDays)
            .Must(QuoteRules.IsValidBalanceDays).WithMessage(QuoteRules.BalanceMessage).WithErrorCode(ErrorCodes.QuoteBalanceInvalid);

        RuleFor(x => x.DeliveryScope)
            .Must(QuoteRules.IsValidScope).WithMessage("Choose where you deliver.").WithErrorCode(ErrorCodes.QuoteDeliveryScopeRequired);

        RuleFor(x => x.DeliveryGovernorateCodes)
            .Must(c => c is { Count: > 0 }).WithMessage("Choose at least one governorate you deliver to.").WithErrorCode(ErrorCodes.QuoteDeliveryGovernoratesRequired)
            .When(x => QuoteRules.ParseScope(x.DeliveryScope) == Domain.Offers.DeliveryScope.SelectedGovernorates);

        RuleFor(x => x.DeliveryCost)
            .Must(QuoteRules.IsValidDeliveryCost).WithMessage("Enter the delivery cost (0 if included), with at most 2 decimals.").WithErrorCode(ErrorCodes.QuoteDeliveryCostInvalid)
            .When(x => QuoteRules.ParseScope(x.DeliveryScope) is Domain.Offers.DeliveryScope.SelectedGovernorates or Domain.Offers.DeliveryScope.AllEgypt);

        RuleFor(x => x.ChangeSummary)
            .MaximumLength(1000).WithMessage("Change summary must not exceed 1000 characters.")
            .Must(s => !NegotiationNote.ContainsContactInfo(s)).WithMessage(NegotiationNote.ContactInfoMessage).WithErrorCode(ErrorCodes.NegotiationNoteContact);

        RuleFor(x => x.Items)
            .NotEmpty().WithMessage("At least one offer line item is required.");

        RuleForEach(x => x.Items).SetValidator(new CreateOfferItemRequestValidator());
    }
}

public class RejectOfferRequestValidator : AbstractValidator<RejectOfferRequest>
{
    public RejectOfferRequestValidator()
    {
        RuleFor(x => x.Reason)
            .NotEmpty().WithMessage("Rejection reason is required.")
            .MaximumLength(1000).WithMessage("Rejection reason must not exceed 1000 characters.");
    }
}

public class WithdrawOfferRequestValidator : AbstractValidator<WithdrawOfferRequest>
{
    public WithdrawOfferRequestValidator()
    {
        RuleFor(x => x.Reason)
            .MaximumLength(1000).WithMessage("Withdrawal reason must not exceed 1000 characters.");
    }
}


/// <summary>Shared quote rules (item 13). Notes use the same 300-char + contact filter as P0 negotiation notes.</summary>
public static class QuoteRules
{
    public const string DepositMessage = "The deposit must be between 0% and 100%, with at most 2 decimals.";
    public const string BalanceMessage = "The balance is due on delivery or 1 to 365 days after it.";
    public const int MaxBalanceDays = 365;

    public static bool HasAtMostTwoDecimals(decimal value) => decimal.Round(value, 2) == value;

    /// <summary>Null = not set (the global default applies). 0 = everything is paid on delivery (the deposit step is skipped); 100 = everything upfront.</summary>
    public static bool IsValidDeposit(decimal? percent) => percent is null || (percent >= 0m && percent <= 100m && HasAtMostTwoDecimals(percent.Value));

    /// <summary>Null = not set (on delivery). 0 = on delivery, N = N days after delivery.</summary>
    public static bool IsValidBalanceDays(int? days) => days is null || (days >= 0 && days <= MaxBalanceDays);

    /// <summary>The stored balance timing: only meaningful when something is left to pay after the deposit.</summary>
    public static int? NormalizeBalanceDays(decimal? depositPercent, int? days) => depositPercent is null or >= 100m ? null : days;

    public static bool IsValidDeliveryCost(decimal? cost) => cost is { } c && c >= 0 && HasAtMostTwoDecimals(c);

    public static DeliveryScope? ParseScope(string? value) =>
        !string.IsNullOrWhiteSpace(value) && !int.TryParse(value, out _) && Enum.TryParse<DeliveryScope>(value.Trim(), true, out var s) && Enum.IsDefined(s) ? s : null;

    public static bool IsValidScope(string? value) => ParseScope(value) is not null;

    public const int AlternativeMaxValues = 12;
    public const int AlternativeValueMaxLength = 100;
    private static readonly System.Text.RegularExpressions.Regex SpecKey = new("^[A-Za-z0-9_]{1,40}$", System.Text.RegularExpressions.RegexOptions.Compiled);

    /// <summary>"I have an alternative" needs 1 to 12 changed spec values (key + short value, no contact details). Null = valid.</summary>
    public static string? AlternativeError(bool isAlternative, IReadOnlyDictionary<string, string>? values)
    {
        if (!isAlternative) return null;
        if (values is null || values.Count == 0 || values.Count > AlternativeMaxValues) return ErrorCodes.OfferAlternativeInvalid;
        foreach (var (key, value) in values)
        {
            if (!SpecKey.IsMatch(key)) return ErrorCodes.OfferAlternativeInvalid;
            if (string.IsNullOrWhiteSpace(value) || value.Trim().Length > AlternativeValueMaxLength) return ErrorCodes.OfferAlternativeInvalid;
            if (NegotiationNote.ContainsContactInfo(value)) return ErrorCodes.OfferAlternativeInvalid;
        }
        return null;
    }

    public static IRuleBuilderOptions<T, string?> ApplyNoteRules<T>(this IRuleBuilder<T, string?> rule) =>
        rule.Must(n => string.IsNullOrWhiteSpace(n) || n.Trim().Length <= NegotiationNote.MaxLength)
                .WithMessage(NegotiationNote.TooLongMessage).WithErrorCode(ErrorCodes.NegotiationNoteTooLong)
            .Must(n => !NegotiationNote.ContainsContactInfo(n))
                .WithMessage(NegotiationNote.ContactInfoMessage).WithErrorCode(ErrorCodes.NegotiationNoteContact);
}
