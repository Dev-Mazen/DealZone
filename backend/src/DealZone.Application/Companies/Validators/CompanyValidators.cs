using DealZone.Application.Companies.DTOs;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Validation;
using DealZone.Domain.Common;
using DealZone.Domain.Exceptions;
using FluentValidation;

namespace DealZone.Application.Companies.Validators;

public class CreateCompanyRequestValidator : AbstractValidator<CreateCompanyRequest>
{
    private readonly IGovernorateDirectory? _governorates;

    public CreateCompanyRequestValidator(IGovernorateDirectory? governorates = null)
    {
        _governorates = governorates;
        // The legal name is optional: the trade name is the one required name (it is used when the legal name is left empty).
        RuleFor(x => x.LegalName)
            .MaximumLength(200).WithMessage("Legal name cannot exceed 200 characters.");

        RuleFor(x => x.MinimumOrder)
            .MaximumLength(60).WithMessage("Minimum order cannot exceed 60 characters.");

        RuleFor(x => x.EstablishedYear)
            .Must(y => y is null || (y >= 1900 && y <= DateTime.UtcNow.Year))
            .WithMessage("Enter a valid founding year.")
            .WithErrorCode(ErrorCodes.ProfileEstablishedYearInvalid);

        RuleFor(x => x.TradeName)
            .NotEmpty().WithMessage("Company trade name is required.")
            .MaximumLength(200).WithMessage("Trade name cannot exceed 200 characters.");

        RuleFor(x => x.IndustrySector)
            .NotEmpty().WithMessage("Industry sector is required.")
            .MaximumLength(100).WithMessage("Industry sector cannot exceed 100 characters.");

        RuleFor(x => x.City)
            .NotEmpty().WithMessage("City is required.")
            .MaximumLength(100).WithMessage("City cannot exceed 100 characters.");

        RuleFor(x => x.Governorate)
            .NotEmpty().WithMessage("Governorate is required.")
            .Must(v => GovernorateRule.IsKnown(_governorates, v)).WithMessage(GovernorateRule.InvalidMessage).WithErrorCode(ErrorCodes.GovernorateInvalid)
            .MaximumLength(100).WithMessage("Governorate cannot exceed 100 characters.");

        RuleFor(x => x.Description)
            .MaximumLength(1000).WithMessage("Description cannot exceed 1000 characters.")
            .When(x => !string.IsNullOrEmpty(x.Description));

        RuleFor(x => x.Website)
            .MaximumLength(255).WithMessage("Website URL cannot exceed 255 characters.")
            .When(x => !string.IsNullOrEmpty(x.Website));

        // P2 A-11: optional, like the commercial register. Without it the supplier is verified by a field visit.
        RuleFor(x => x.TaxIdNumber)
            .MaximumLength(50).WithMessage("Tax ID cannot exceed 50 characters.");

        // Item 14: optional. Suppliers without a commercial register are verified by a field visit.
        RuleFor(x => x.CommercialRegistrationNumber)
            .MaximumLength(50).WithMessage("Commercial registration number cannot exceed 50 characters.");

        RuleFor(x => x.CorporateEmail)
            .NotEmpty().WithMessage("Corporate email is required.")
            .EmailAddress().WithMessage("A valid corporate email address is required.")
            .MaximumLength(256).WithMessage("Corporate email cannot exceed 256 characters.");

        RuleFor(x => x.CorporatePhone)
            .NotEmpty().WithMessage("Corporate phone number is required.")
            .MaximumLength(30).WithMessage("Corporate phone number cannot exceed 30 characters.");

        RuleFor(x => x.AddressLine1)
            .NotEmpty().WithMessage("Address line 1 is required.")
            .MaximumLength(200).WithMessage("Address line 1 cannot exceed 200 characters.");

        RuleFor(x => x.AddressLine2)
            .MaximumLength(200).WithMessage("Address line 2 cannot exceed 200 characters.")
            .When(x => !string.IsNullOrEmpty(x.AddressLine2));

        RuleFor(x => x.PostalCode)
            .MaximumLength(20).WithMessage("Postal code cannot exceed 20 characters.")
            .When(x => !string.IsNullOrEmpty(x.PostalCode));

        RuleFor(x => x.CompanyType)
            .NotEmpty().WithMessage("CompanyType is required and must be either 'Buyer' or 'Supplier'.")
            .Must(t => t != null && (t.Equals("Buyer", StringComparison.OrdinalIgnoreCase) || t.Equals("Supplier", StringComparison.OrdinalIgnoreCase)))
            .WithMessage("CompanyType must be either 'Buyer' or 'Supplier'.");
    }
}

public class UpdateCompanyProfileRequestValidator : AbstractValidator<UpdateCompanyProfileRequest>
{
    private readonly IGovernorateDirectory? _governorates;

    public UpdateCompanyProfileRequestValidator(IGovernorateDirectory? governorates = null)
    {
        _governorates = governorates;
        RuleFor(x => x.MinimumOrder)
            .MaximumLength(60).WithMessage("Minimum order cannot exceed 60 characters.");

        RuleFor(x => x.EstablishedYear)
            .Must(y => y is null || (y >= 1900 && y <= DateTime.UtcNow.Year))
            .WithMessage("Enter a valid founding year.")
            .WithErrorCode(ErrorCodes.ProfileEstablishedYearInvalid);

        RuleFor(x => x.TradeName)
            .NotEmpty().WithMessage("Trade name is required.")
            .MaximumLength(200).WithMessage("Trade name cannot exceed 200 characters.");

        RuleFor(x => x.City)
            .NotEmpty().WithMessage("City is required.")
            .MaximumLength(100).WithMessage("City cannot exceed 100 characters.");

        RuleFor(x => x.Governorate)
            .NotEmpty().WithMessage("Governorate is required.")
            .Must(v => GovernorateRule.IsKnown(_governorates, v)).WithMessage(GovernorateRule.InvalidMessage).WithErrorCode(ErrorCodes.GovernorateInvalid)
            .MaximumLength(100).WithMessage("Governorate cannot exceed 100 characters.");

        RuleFor(x => x.Description)
            .MaximumLength(1000).WithMessage("Description cannot exceed 1000 characters.")
            .When(x => !string.IsNullOrEmpty(x.Description));

        RuleFor(x => x.Website)
            .MaximumLength(255).WithMessage("Website URL cannot exceed 255 characters.")
            .When(x => !string.IsNullOrEmpty(x.Website));
    }
}

public class AddCompanyMemberRequestValidator : AbstractValidator<AddCompanyMemberRequest>
{
    public AddCompanyMemberRequestValidator()
    {
        RuleFor(x => x.Email)
            .NotEmpty().WithMessage("Member email address is required.")
            .EmailAddress().WithMessage("A valid email address is required.")
            .MaximumLength(256).WithMessage("Email cannot exceed 256 characters.");

        RuleFor(x => x.Role)
            .IsInEnum().WithMessage("A valid company role is required.");
    }
}

public class UpdateCompanyMemberRoleRequestValidator : AbstractValidator<UpdateCompanyMemberRoleRequest>
{
    public UpdateCompanyMemberRoleRequestValidator()
    {
        RuleFor(x => x.Role)
            .IsInEnum().WithMessage("A valid company role is required.");
    }
}


