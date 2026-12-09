using DealZone.Application.Purchasing.Validators;
using Xunit;

namespace DealZone.UnitTests.Purchasing;

/// <summary>Negotiation notes: max 300 chars, no phone/email/link.</summary>
public class NegotiationNoteTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Can you deliver by 12/12/2026? We need 300 m of 180 GSM cotton.")]
    [InlineData("السعر 12500 جنيه للطن، والتسليم خلال 10 أيام")]
    [InlineData("Width 150 cm, colour navy, quantity 1,000,000 m")]
    public void AcceptsNormalNotes(string? note)
    {
        Assert.Null(NegotiationNote.Validate(note));
    }

    [Theory]
    [InlineData("call me 01012345678")]
    [InlineData("كلمني على 010 1234 5678")]
    [InlineData("+20 101 234 5678")]
    [InlineData("رقمي ٠١٠١٢٣٤٥٦٧٨")]
    [InlineData("landline 02-2345-6789")]
    [InlineData("mail sales@weaver.com")]
    [InlineData("sales (at) weaver.com")]
    [InlineData("see https://example.org/catalog")]
    [InlineData("www.weaver-eg.com")]
    [InlineData("wa.me/201012345678")]
    [InlineData("our site weaver.eg")]
    public void RejectsContactDetails(string note)
    {
        Assert.Equal(NegotiationNote.ContactInfoMessage, NegotiationNote.Validate(note));
    }

    [Fact]
    public void RejectsNotesOver300Characters()
    {
        Assert.Null(NegotiationNote.Validate(new string('a', 300)));
        Assert.Equal(NegotiationNote.TooLongMessage, NegotiationNote.Validate(new string('a', 301)));
    }
}
