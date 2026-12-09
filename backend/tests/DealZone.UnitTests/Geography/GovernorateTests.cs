using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Validation;
using DealZone.Application.Rfqs.DTOs;
using DealZone.Application.Rfqs.Validators;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Geography;

namespace DealZone.UnitTests.Geography;

public class GovernorateTests
{
    [Fact]
    public void Seed_Has27EgyptianGovernorates_WithUniqueCodes()
    {
        Assert.Equal(27, GovernorateSeed.Egypt.Count);
        Assert.All(GovernorateSeed.Egypt, g => Assert.Equal("EG", g.CountryCode));
        Assert.Equal(27, GovernorateSeed.Egypt.Select(g => g.Code).Distinct().Count());
    }

    [Theory]
    [InlineData("Cairo", "cairo")]
    [InlineData("القاهرة", "cairo")]
    [InlineData("القاهره", "cairo")]
    [InlineData("الاسكندرية", "alexandria")]
    [InlineData("Fayoum", "faiyum")]
    [InlineData("Kafr el-Sheikh", "kafr_el_sheikh")]
    [InlineData(" port said ", "port_said")]
    [InlineData("new_valley", "new_valley")]
    public void Matcher_MapsNamesCodesAndOldSpellings(string input, string expected)
        => Assert.Equal(expected, GovernorateMatcher.Match(GovernorateSeed.Egypt, input)?.Code);

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Paris")]
    [InlineData("Cairo Giza")]
    public void Matcher_NeverGuesses(string? input) => Assert.Null(GovernorateMatcher.Match(GovernorateSeed.Egypt, input));

    private sealed class FakeDirectory(params GovernorateDto[] rows) : IGovernorateDirectory
    {
        private readonly List<Governorate> _all = rows.Select(r => new Governorate { Code = r.Code, NameAr = r.NameAr, NameEn = r.NameEn, CountryCode = r.CountryCode, IsActive = r.IsActive }).ToList();
        public IReadOnlyList<GovernorateDto> GetActive(string? countryCode = null) => rows.Where(r => r.IsActive).ToList();
        public GovernorateDto? Resolve(string? nameOrCode)
        {
            var g = GovernorateMatcher.Match(_all, nameOrCode);
            return g is null ? null : rows.Single(r => r.Code == g.Code);
        }
        public void Invalidate() { }
    }

    [Fact]
    public void Rule_UsesTheTable_SoANewCountryNeedsNoCode_AndInactiveRowsAreRejected()
    {
        var dir = new FakeDirectory(
            new GovernorateDto("riyadh", "الرياض", "Riyadh", "SA", true, 10),
            new GovernorateDto("cairo", "القاهرة", "Cairo", "EG", false, 20));
        Assert.True(GovernorateRule.IsKnown(dir, "Riyadh"));
        Assert.False(GovernorateRule.IsKnown(dir, "Cairo"));  // deactivated in the table
        Assert.True(GovernorateRule.IsKnown(null, "Cairo"));  // no table (hand-built validator): seed list
    }

    [Fact]
    public void RfqValidator_ReturnsTheGovernorateErrorCode()
    {
        var validator = new CreateRfqRequestValidator(new FakeDirectory(new GovernorateDto("cairo", "القاهرة", "Cairo", "EG", true, 10)));
        var result = validator.Validate(new CreateRfqRequest("Title", null, null, "Atlantis", "City", "Address", DateTimeOffset.UtcNow.AddDays(7), null, null, null, null, false, []));
        Assert.Contains(result.Errors, e => e.PropertyName == "DeliveryGovernorate" && e.ErrorCode == ErrorCodes.GovernorateInvalid);
    }
}
