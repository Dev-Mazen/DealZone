using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Application.Deals.DTOs;
using FluentValidation;

namespace DealZone.Application.Deals.Validators;

public class CancelDealRequestValidator : AbstractValidator<CancelDealRequest>
{
    public CancelDealRequestValidator()
    {
        RuleFor(x => x.Reason)
            .NotEmpty().WithMessage("Cancellation reason is required.")
            .MaximumLength(500).WithMessage("Cancellation reason cannot exceed 500 characters.");
    }
}

public class CreateDisputeRequestValidator : AbstractValidator<CreateDisputeRequest>
{
    public CreateDisputeRequestValidator()
    {
        RuleFor(x => x.Category)
            .IsInEnum().WithMessage("A valid dispute category is required.")
            .WithErrorCode(ErrorCodes.DisputeDescriptionInvalid);

        RuleFor(x => x.Description)
            .NotEmpty().WithMessage("Dispute description is required.").WithErrorCode(ErrorCodes.DisputeDescriptionInvalid)
            .MinimumLength(10).WithMessage("Dispute description must be at least 10 characters.").WithErrorCode(ErrorCodes.DisputeDescriptionInvalid)
            .MaximumLength(2000).WithMessage("Dispute description cannot exceed 2000 characters.").WithErrorCode(ErrorCodes.DisputeDescriptionInvalid);
    }
}

public class ResolveDisputeRequestValidator : AbstractValidator<ResolveDisputeRequest>
{
    /// <summary>Statuses an admin can send a disputed deal back to (the transition table is the final judge).</summary>
    public static readonly OrderStatus[] ReturnTargets =
        [OrderStatus.Confirmed, OrderStatus.DepositPaid, OrderStatus.Delivered, OrderStatus.Completed];

    public ResolveDisputeRequestValidator()
    {
        RuleFor(x => x.Action)
            .IsInEnum().WithMessage("A valid dispute outcome is required.").WithErrorCode(ErrorCodes.DisputeOutcomeInvalid);

        RuleFor(x => x.Favor)
            .IsInEnum().WithMessage("A valid value is required.").WithErrorCode(ErrorCodes.DisputeOutcomeInvalid);

        RuleFor(x => x.ResolutionNotes)
            .NotEmpty().WithMessage("Resolution notes are required.").WithErrorCode(ErrorCodes.DisputeNotesRequired)
            .MinimumLength(5).WithMessage("Resolution notes must be at least 5 characters.").WithErrorCode(ErrorCodes.DisputeNotesRequired)
            .MaximumLength(2000).WithMessage("Resolution notes cannot exceed 2000 characters.").WithErrorCode(ErrorCodes.DisputeNotesRequired);

        RuleFor(x => x.TargetStatus)
            .Must((r, t) => t.HasValue && ReturnTargets.Contains(t.Value))
            .When(x => x.Action == DisputeResolutionAction.ReturnToStatus)
            .WithMessage("Choose the status to return the deal to.").WithErrorCode(ErrorCodes.DisputeTargetInvalid);
    }
}

public class DisputeResponseRequestValidator : AbstractValidator<DisputeResponseRequest>
{
    public DisputeResponseRequestValidator()
    {
        RuleFor(x => x.Note)
            .NotEmpty().WithMessage("A reply is required.").WithErrorCode(ErrorCodes.DisputeResponseInvalid)
            .MinimumLength(10).WithMessage("The reply must be at least 10 characters.").WithErrorCode(ErrorCodes.DisputeResponseInvalid)
            .MaximumLength(2000).WithMessage("The reply cannot exceed 2000 characters.").WithErrorCode(ErrorCodes.DisputeResponseInvalid);
    }
}
