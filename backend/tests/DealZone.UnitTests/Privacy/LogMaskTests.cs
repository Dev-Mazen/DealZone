using DealZone.Application.Common.Privacy;

namespace DealZone.UnitTests.Privacy;

public class LogMaskTests
{
    [Theory]
    [InlineData("mona.ali@example.com", "m***@example.com")]
    [InlineData("  a@b.co ", "a***@b.co")]
    [InlineData("x@y", "x***@y")]
    [InlineData("not-an-email", "***")]
    [InlineData("@example.com", "***")]
    [InlineData("user@", "***")]
    [InlineData("", "***")]
    [InlineData(null, "***")]
    public void Email_IsMasked(string? input, string expected) => Assert.Equal(expected, LogMask.Email(input));

    [Fact]
    public void Email_NeverContainsTheLocalPart()
        => Assert.DoesNotContain("mona.ali", LogMask.Email("mona.ali@example.com"));
}
