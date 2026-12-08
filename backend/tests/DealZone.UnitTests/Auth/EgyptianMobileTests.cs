using DealZone.Application.Auth.DTOs;
using DealZone.Application.Auth.Validators;
using DealZone.Application.Common.Validation;
using Xunit;

namespace DealZone.UnitTests.Auth;

/// <summary>P0-6: mobile required at registration, Egyptian format, one stored form.</summary>
public class EgyptianMobileTests
{
    [Theory]
    [InlineData("01012345678", "+201012345678")]
    [InlineData("01112345678", "+201112345678")]
    [InlineData("01212345678", "+201212345678")]
    [InlineData("01512345678", "+201512345678")]
    [InlineData("+201012345678", "+201012345678")]
    [InlineData("00201012345678", "+201012345678")]
    [InlineData(" 010 1234 5678 ", "+201012345678")]
    [InlineData("010-1234-5678", "+201012345678")]
    [InlineData("٠١٠١٢٣٤٥٦٧٨", "+201012345678")]
    public void Normalize_ValidInputs_ToSingleForm(string input, string expected)
    {
        Assert.Equal(expected, EgyptianMobile.Normalize(input));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("01312345678")]     // no such operator prefix
    [InlineData("0101234567")]      // too short
    [InlineData("010123456789")]    // too long
    [InlineData("1012345678")]      // missing leading 0
    [InlineData("+2001012345678")]  // extra 0 after country code
    [InlineData("0223456789")]      // landline
    [InlineData("+966512345678")]   // not Egypt
    [InlineData("phone")]
    public void Normalize_InvalidInputs_ReturnNull(string? input)
    {
        Assert.Null(EgyptianMobile.Normalize(input));
    }

    private static RegisterRequest Register(string? phone) =>
        new("new@company.test", "Str0ng!Pass", "Ahmed Ali", phone);

    [Fact]
    public void Register_WithoutMobile_Fails()
    {
        var result = new RegisterRequestValidator().Validate(Register(null));

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(RegisterRequest.PhoneNumber) && e.ErrorMessage == EgyptianMobile.RequiredMessage);
    }

    [Theory]
    [InlineData("01312345678")]
    [InlineData("12345")]
    public void Register_WithInvalidMobile_Fails(string phone)
    {
        var result = new RegisterRequestValidator().Validate(Register(phone));

        Assert.Contains(result.Errors, e => e.PropertyName == nameof(RegisterRequest.PhoneNumber) && e.ErrorMessage == EgyptianMobile.InvalidMessage);
    }

    [Theory]
    [InlineData("01012345678")]
    [InlineData("+201012345678")]
    public void Register_WithValidMobile_Passes(string phone)
    {
        Assert.True(new RegisterRequestValidator().Validate(Register(phone)).IsValid);
    }

    [Fact]
    public void UpdateProfile_WithoutMobile_StillValid_ForExistingAccounts()
    {
        Assert.True(new UpdateProfileRequestValidator().Validate(new UpdateProfileRequest("Ahmed Ali", null)).IsValid);
    }

    [Fact]
    public void UpdateProfile_WithInvalidMobile_Fails()
    {
        Assert.False(new UpdateProfileRequestValidator().Validate(new UpdateProfileRequest("Ahmed Ali", "0123")).IsValid);
    }

    [Fact]
    public void Messages_DoNotClaimTheNumberIsVerified()
    {
        foreach (var msg in new[] { EgyptianMobile.InvalidMessage, EgyptianMobile.RequiredMessage })
            Assert.DoesNotContain("verif", msg, StringComparison.OrdinalIgnoreCase);
    }
}
