using DealZone.Application.Offers.Validators;
using DealZone.Application.Purchasing.DTOs;
using DealZone.Domain.Exceptions;
using FluentValidation;

namespace DealZone.Application.Purchasing.Validators;

public class CreateDirectPurchaseRequestValidator : AbstractValidator<CreateDirectPurchaseRequest>
{
    public CreateDirectPurchaseRequestValidator()
    {
        RuleFor(x => x.CatalogProductId)
            .NotEmpty()
            .WithMessage("Catalog product ID is required.");

        RuleFor(x => x.Quantity)
            .GreaterThan(0)
            .WithMessage("Purchase quantity must be greater than zero.");

        RuleFor(x => x.DeliveryAddress)
            .MaximumLength(500)
            .WithMessage("Delivery address must not exceed 500 characters.");

        // Item 12: same short-note rules as quotes and negotiations (300 chars, no contact details).
        RuleFor(x => x.Notes).ApplyNoteRules();
    }
}

public class SupplierOrderResponseRequestValidator : AbstractValidator<SupplierOrderResponseRequest>
{
    public SupplierOrderResponseRequestValidator()
    {
        RuleFor(x => x.UnitPrice)
            .Must(p => p is null || (p > 0 && QuoteRules.HasAtMostTwoDecimals(p.Value)))
            .WithMessage("Enter a unit price greater than 0 with at most 2 decimals.")
            .WithErrorCode(ErrorCodes.DirectOrderPriceInvalid);
        RuleFor(x => x.Note).ApplyNoteRules();
    }
}

public class DeclineDirectOrderRequestValidator : AbstractValidator<DeclineDirectOrderRequest>
{
    public DeclineDirectOrderRequestValidator()
    {
        RuleFor(x => x.Reason)
            .Must(r => !string.IsNullOrWhiteSpace(r) && r.Trim().Length >= 3)
            .WithMessage("Write a short reason.")
            .WithErrorCode(ErrorCodes.DirectOrderReasonRequired);
        RuleFor(x => x.Reason).ApplyNoteRules();
    }
}

