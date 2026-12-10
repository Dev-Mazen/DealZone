using DealZone.Application.Companies.DTOs;
using DealZone.Application.Companies.Validators;

namespace DealZone.UnitTests.Companies;

public class CompanyValidatorTests
{
    private readonly CreateCompanyRequestValidator _createValidator = new();
    private readonly UpdateCompanyProfileRequestValidator _updateValidator = new();
    private readonly AddCompanyMemberRequestValidator _addMemberValidator = new();
    private readonly UpdateCompanyMemberRoleRequestValidator _updateRoleValidator = new();

    [Fact]
    public async Task CreateCompanyRequestValidator_ValidRequest_ShouldPass()
    {
        var request = new CreateCompanyRequest(
            LegalName: "Alexandria Steel Corp",
            TradeName: "AlexSteel",
            IndustrySector: "Metals & Mining",
            City: "Alexandria",
            Governorate: "Alexandria",
            Description: "Leading steel rolling supplier",
            Website: "https://alexsteel.com.eg",
            TaxIdNumber: "123-456-789",
            CommercialRegistrationNumber: "987654",
            CorporateEmail: "procurement@alexsteel.com.eg",
            CorporatePhone: "+2034000100",
            AddressLine1: "Industrial Zone 4, Borg El Arab",
            AddressLine2: null,
            PostalCode: "21934",
            CompanyType: "Buyer");

        var result = await _createValidator.ValidateAsync(request);

        Assert.True(result.IsValid);
    }

    [Fact]
    public async Task CreateCompanyRequestValidator_WithoutCommercialRegister_ShouldPass()
    {
        // Item 14: a small workshop without a commercial register can register (level 2 = field visit).
        var request = new CreateCompanyRequest("Shubra Knitting", "Shubra Knitting", "Textiles", "Cairo", "Cairo", null, null,
            "123-456-789", null, "info@shubra-knit.test", "+201001234567", "Shubra El Kheima", null, null, "Supplier");

        var result = await _createValidator.ValidateAsync(request);

        Assert.True(result.IsValid, string.Join("; ", result.Errors.Select(e => e.ErrorMessage)));
    }

    private static CreateCompanyRequest Req(string? legal = "", string trade = "AlexSteel", string? minOrder = null, int? year = null) =>
        new(legal, trade, "Textiles", "Cairo", "Cairo", null, null, null, null, "a@b.test", "+201001234567", "Street 1", null, null, "Supplier",
            MinimumOrder: minOrder, IssuesInvoices: true, EstablishedYear: year);

    [Theory]
    [InlineData("")]
    [InlineData(null)]
    public async Task CreateCompany_LegalNameIsOptional(string? legal)
    {
        var result = await _createValidator.ValidateAsync(Req(legal));
        Assert.True(result.IsValid, string.Join("; ", result.Errors.Select(e => e.ErrorMessage)));
    }

    [Fact]
    public async Task CreateCompany_TradeNameStaysRequired()
    {
        var result = await _createValidator.ValidateAsync(Req(trade: ""));
        Assert.Contains(result.Errors, e => e.PropertyName == "TradeName");
    }

    [Theory]
    [InlineData("500 m", 2020, true)]
    [InlineData(null, null, true)]
    [InlineData("x", 1800, false)]
    [InlineData("x", 3000, false)]
    public async Task CreateCompany_SupplierProfileFields_AreValidated(string? minOrder, int? year, bool valid)
    {
        var result = await _createValidator.ValidateAsync(Req(minOrder: minOrder, year: year));
        Assert.Equal(valid, result.IsValid);
    }

    [Fact]
    public async Task CreateCompany_MinimumOrderIsLengthLimited()
    {
        var result = await _createValidator.ValidateAsync(Req(minOrder: new string('x', 61)));
        Assert.Contains(result.Errors, e => e.PropertyName == "MinimumOrder");
    }

    [Theory]
    [InlineData("buyer", true)]
    [InlineData("Supplier", true)]
    [InlineData(null, true)]
    [InlineData("admin", false)]
    public async Task Register_AccountIntent_IsValidated(string? intent, bool valid)
    {
        var v = new DealZone.Application.Auth.Validators.RegisterRequestValidator();
        var r = await v.ValidateAsync(new DealZone.Application.Auth.DTOs.RegisterRequest(
            "a@b.test", "Passw0rd!x", "Name", "01001234567", "ar", intent));
        Assert.Equal(valid, r.IsValid);
    }

    [Fact]
    public async Task CreateCompanyRequestValidator_InvalidEmail_ShouldFail()
    {
        var request = new CreateCompanyRequest(
            LegalName: "Alex Steel",
            TradeName: "AlexSteel",
            IndustrySector: "Metals",
            City: "Alexandria",
            Governorate: "Alexandria",
            Description: null,
            Website: null,
            TaxIdNumber: "123-456-789",
            CommercialRegistrationNumber: "987654",
            CorporateEmail: "not-an-email",
            CorporatePhone: "+2034000100",
            AddressLine1: "Borg El Arab",
            AddressLine2: null,
            PostalCode: null,
            CompanyType: "Buyer");

        var result = await _createValidator.ValidateAsync(request);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateCompanyRequest.CorporateEmail));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public async Task CreateCompanyRequestValidator_MissingCompanyType_ShouldFail(string? companyType)
    {
        var request = new CreateCompanyRequest(
            LegalName: "Alex Steel",
            TradeName: "AlexSteel",
            IndustrySector: "Metals",
            City: "Alexandria",
            Governorate: "Alexandria",
            Description: null,
            Website: null,
            TaxIdNumber: "123-456-789",
            CommercialRegistrationNumber: "987654",
            CorporateEmail: "procurement@alexsteel.com.eg",
            CorporatePhone: "+2034000100",
            AddressLine1: "Borg El Arab",
            AddressLine2: null,
            PostalCode: null,
            CompanyType: companyType!);

        var result = await _createValidator.ValidateAsync(request);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateCompanyRequest.CompanyType));
    }

    [Theory]
    [InlineData("Both")]
    [InlineData("Broker")]
    [InlineData("Invalid")]
    public async Task CreateCompanyRequestValidator_InvalidCompanyType_ShouldFail(string companyType)
    {
        var request = new CreateCompanyRequest(
            LegalName: "Alex Steel",
            TradeName: "AlexSteel",
            IndustrySector: "Metals",
            City: "Alexandria",
            Governorate: "Alexandria",
            Description: null,
            Website: null,
            TaxIdNumber: "123-456-789",
            CommercialRegistrationNumber: "987654",
            CorporateEmail: "procurement@alexsteel.com.eg",
            CorporatePhone: "+2034000100",
            AddressLine1: "Borg El Arab",
            AddressLine2: null,
            PostalCode: null,
            CompanyType: companyType!);

        var result = await _createValidator.ValidateAsync(request);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateCompanyRequest.CompanyType));
    }

    [Theory]
    [InlineData("Buyer")]
    [InlineData("buyer")]
    [InlineData("Supplier")]
    [InlineData("supplier")]
    public async Task CreateCompanyRequestValidator_ValidCompanyType_ShouldPass(string companyType)
    {
        var request = new CreateCompanyRequest(
            LegalName: "Alex Steel",
            TradeName: "AlexSteel",
            IndustrySector: "Metals",
            City: "Alexandria",
            Governorate: "Alexandria",
            Description: null,
            Website: null,
            TaxIdNumber: "123-456-789",
            CommercialRegistrationNumber: "987654",
            CorporateEmail: "procurement@alexsteel.com.eg",
            CorporatePhone: "+2034000100",
            AddressLine1: "Borg El Arab",
            AddressLine2: null,
            PostalCode: null,
            CompanyType: companyType!);

        var result = await _createValidator.ValidateAsync(request);

        Assert.True(result.IsValid);
    }

    [Fact]
    public async Task UpdateCompanyProfileRequestValidator_ValidRequest_ShouldPass()
    {
        var request = new UpdateCompanyProfileRequest(
            TradeName: "Alexandria Steel Updated",
            City: "New Borg El Arab",
            Governorate: "Alexandria",
            Description: "Updated description",
            Website: "https://new.alexsteel.com.eg");

        var result = await _updateValidator.ValidateAsync(request);

        Assert.True(result.IsValid);
    }

    [Fact]
    public async Task UpdateCompanyProfileRequestValidator_EmptyTradeName_ShouldFail()
    {
        var request = new UpdateCompanyProfileRequest(
            TradeName: "",
            City: "Alexandria",
            Governorate: "Alexandria",
            Description: null,
            Website: null);

        var result = await _updateValidator.ValidateAsync(request);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(UpdateCompanyProfileRequest.TradeName));
    }

    // ─── Phase B: Company Member Validators ──────────────────────────────────

    [Fact]
    public async Task AddCompanyMemberRequestValidator_ValidRequest_ShouldPass()
    {
        var request = new AddCompanyMemberRequest("engineer@factory.eg", DealZone.Domain.Companies.CompanyRole.ProcurementManager);
        var result = await _addMemberValidator.ValidateAsync(request);
        Assert.True(result.IsValid);
    }

    [Theory]
    [InlineData("")]
    [InlineData("not-an-email")]
    public async Task AddCompanyMemberRequestValidator_InvalidEmail_ShouldFail(string email)
    {
        var request = new AddCompanyMemberRequest(email, DealZone.Domain.Companies.CompanyRole.Member);
        var result = await _addMemberValidator.ValidateAsync(request);
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(AddCompanyMemberRequest.Email));
    }

    [Fact]
    public async Task AddCompanyMemberRequestValidator_InvalidRole_ShouldFail()
    {
        var request = new AddCompanyMemberRequest("valid@factory.eg", (DealZone.Domain.Companies.CompanyRole)999);
        var result = await _addMemberValidator.ValidateAsync(request);
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(AddCompanyMemberRequest.Role));
    }

    [Fact]
    public async Task UpdateCompanyMemberRoleRequestValidator_ValidRole_ShouldPass()
    {
        var request = new UpdateCompanyMemberRoleRequest(DealZone.Domain.Companies.CompanyRole.SalesManager);
        var result = await _updateRoleValidator.ValidateAsync(request);
        Assert.True(result.IsValid);
    }

    [Fact]
    public async Task UpdateCompanyMemberRoleRequestValidator_InvalidRole_ShouldFail()
    {
        var request = new UpdateCompanyMemberRoleRequest((DealZone.Domain.Companies.CompanyRole)999);
        var result = await _updateRoleValidator.ValidateAsync(request);
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(UpdateCompanyMemberRoleRequest.Role));
    }
}

