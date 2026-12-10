using DealZone.Domain.Companies;

namespace DealZone.UnitTests.Verification;

/// <summary>P2 A-11: the commercial register and the tax card are both optional; together they are the documents route.</summary>
public class VerificationRulesTests
{
    private static readonly VerificationDocumentType CR = VerificationDocumentType.CommercialRegister;
    private static readonly VerificationDocumentType Tax = VerificationDocumentType.TaxCard;

    [Fact]
    public void Supplier_WithBothDocuments_FollowsTheDocumentsRoute()
    {
        Assert.Equal(VerificationRoute.Documents, VerificationRules.RouteFor(CompanyType.Supplier, [CR, Tax]));
        Assert.Empty(VerificationRules.MissingBaseDocuments([CR, Tax]));
    }

    [Theory]
    [InlineData(VerificationDocumentType.CommercialRegister, VerificationDocumentType.TaxCard)]
    [InlineData(VerificationDocumentType.TaxCard, VerificationDocumentType.CommercialRegister)]
    public void Supplier_WithOnlyOneDocument_IsAFieldVisitCandidate(VerificationDocumentType uploaded, VerificationDocumentType missing)
    {
        Assert.Equal(VerificationRoute.FieldVisit, VerificationRules.RouteFor(CompanyType.Supplier, [uploaded, VerificationDocumentType.QualityCertificate]));
        Assert.Equal([missing], VerificationRules.MissingBaseDocuments([uploaded]));
    }

    [Fact]
    public void Supplier_WithNoDocuments_IsAFieldVisitCandidate()
    {
        Assert.Equal(VerificationRoute.FieldVisit, VerificationRules.RouteFor(CompanyType.Supplier, []));
        Assert.Equal([CR, Tax], VerificationRules.MissingBaseDocuments([]));
    }

    [Fact]
    public void Buyer_FollowsTheSameRouteAsASupplier()
    {
        Assert.Equal(VerificationRoute.FieldVisit, VerificationRules.RouteFor(CompanyType.Buyer, []));
        Assert.Equal(VerificationRoute.FieldVisit, VerificationRules.RouteFor(CompanyType.Buyer, [Tax]));
        Assert.Equal(VerificationRoute.Documents, VerificationRules.RouteFor(CompanyType.Buyer, [CR, Tax]));
    }

    [Fact]
    public void OnlyTheRegisterAndTheTaxCard_AreBaseDocuments()
    {
        Assert.True(VerificationRules.IsBaseDocument(CR));
        Assert.True(VerificationRules.IsBaseDocument(Tax));
        Assert.False(VerificationRules.IsBaseDocument(VerificationDocumentType.IndustrialRegister));
        Assert.False(VerificationRules.IsBaseDocument(VerificationDocumentType.Other));
    }

    [Fact]
    public void IssuesInvoices_IsDerived_TaxCardFirst_ThenFieldVisit_ThenLegacyAnswer()
    {
        Assert.Equal((true, InvoicesSource.TaxCard), SupplierProfileRules.ResolveIssuesInvoices(true, false, false));
        Assert.Equal((false, InvoicesSource.FieldVisit), SupplierProfileRules.ResolveIssuesInvoices(false, false, true));
        Assert.Equal((true, InvoicesSource.Profile), SupplierProfileRules.ResolveIssuesInvoices(false, null, true));
        Assert.Equal(((bool?)null, (string?)null), SupplierProfileRules.ResolveIssuesInvoices(false, null, null));
    }
}
