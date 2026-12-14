using DealZone.Domain.Companies;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace DealZone.Infrastructure.Persistence.Configurations;

public class CompanyConfiguration : IEntityTypeConfiguration<Company>
{
    public void Configure(EntityTypeBuilder<Company> builder)
    {
        builder.ToTable("Companies");

        builder.HasKey(c => c.Id);

        builder.Property(c => c.LegalName)
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(c => c.TradeName)
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(c => c.IndustrySector)
            .HasMaxLength(100)
            .IsRequired();

        // Phase 3.5: the sector the company registered for + consent to be told when it opens (future notifier query).
        builder.HasOne<DealZone.Domain.Catalog.MaterialCategory>()
            .WithMany()
            .HasForeignKey(c => c.SectorId)
            .OnDelete(DeleteBehavior.Restrict);
        builder.Property(c => c.NotifyOnSectorOpen).HasDefaultValue(false);
        builder.HasIndex(c => new { c.SectorId, c.NotifyConsentAtUtc }).HasDatabaseName("IX_Companies_SectorId_NotifyConsent");

        builder.Property(c => c.City)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(c => c.Governorate)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(c => c.Description)
            .HasMaxLength(1000);

        builder.Property(c => c.Website)
            .HasMaxLength(255);

        builder.Property(c => c.CompanyType)
            .HasConversion<string>()
            .HasMaxLength(20)
            .IsRequired();

        builder.Property(c => c.RejectionReason)
            .HasMaxLength(500);

        builder.Property(c => c.VerificationLevel)
            .HasConversion<int>()
            .HasDefaultValue(VerificationLevel.None);

        builder.Property(c => c.VerificationMethod)
            .HasConversion<int>()
            .HasDefaultValue(VerificationMethod.None);

        builder.Property(c => c.DocumentsVerificationStatus)
            .HasConversion<int>()
            .HasDefaultValue(CompanyVerificationStatus.Pending);

        builder.Property(c => c.FieldVisitVerificationStatus)
            .HasConversion<int>()
            .HasDefaultValue(CompanyVerificationStatus.Pending);

        builder.Property(c => c.MinimumOrder)
            .HasMaxLength(60);

        builder.Property(c => c.CreatedBy)
            .HasMaxLength(100);

        builder.Property(c => c.LastModifiedBy)
            .HasMaxLength(100);

        builder.Property(c => c.DeletedBy)
            .HasMaxLength(100);

        builder.Property(c => c.IsActive)
            .HasDefaultValue(true);

        builder.Property(c => c.IsDeleted)
            .HasDefaultValue(false);

        builder.Property(c => c.RowVersion)
            .IsRowVersion();

        builder.HasIndex(c => c.VerificationStatus);
        builder.HasIndex(c => c.Governorate);
        builder.Property(c => c.GovernorateCode).HasMaxLength(50);
        builder.HasOne<DealZone.Domain.Geography.Governorate>().WithMany().HasForeignKey(c => c.GovernorateCode).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(c => c.GovernorateCode);

        builder.HasQueryFilter(c => !c.IsDeleted);

        builder.HasOne(c => c.PrimaryContactUser)
            .WithMany()
            .HasForeignKey(c => c.PrimaryContactUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(c => c.VerifiedByUser)
            .WithMany()
            .HasForeignKey(c => c.VerifiedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(c => c.ContactDetails)
            .WithOne(cd => cd.Company)
            .HasForeignKey<CompanyContactDetails>(cd => cd.CompanyId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(c => c.Members)
            .WithOne(m => m.Company)
            .HasForeignKey(m => m.CompanyId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(c => c.VerificationDocuments)
            .WithOne(d => d.Company)
            .HasForeignKey(d => d.CompanyId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class CompanyContactDetailsConfiguration : IEntityTypeConfiguration<CompanyContactDetails>
{
    public void Configure(EntityTypeBuilder<CompanyContactDetails> builder)
    {
        builder.ToTable("CompanyContactDetails");

        builder.HasKey(cd => cd.CompanyId);

        // Optional since P2 A-11 (CR and tax card both optional): unique only when present.
        builder.Property(cd => cd.TaxIdNumber)
            .HasMaxLength(50);

        builder.HasIndex(cd => cd.TaxIdNumber)
            .IsUnique()
            .HasFilter("[TaxIdNumber] IS NOT NULL");

        builder.Property(cd => cd.CommercialRegistrationNumber)
            .HasMaxLength(50);

        // Optional since item 14: unique only when present.
        builder.HasIndex(cd => cd.CommercialRegistrationNumber)
            .IsUnique()
            .HasFilter("[CommercialRegistrationNumber] IS NOT NULL");

        builder.Property(cd => cd.CorporateEmail)
            .HasMaxLength(256)
            .IsRequired();

        builder.Property(cd => cd.CorporatePhone)
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(cd => cd.AddressLine1)
            .HasMaxLength(250)
            .IsRequired();

        builder.Property(cd => cd.AddressLine2)
            .HasMaxLength(250);

        builder.Property(cd => cd.PostalCode)
            .HasMaxLength(20);

        builder.HasQueryFilter(cd => !cd.Company.IsDeleted);
    }
}

public class CompanyMemberConfiguration : IEntityTypeConfiguration<CompanyMember>
{
    public void Configure(EntityTypeBuilder<CompanyMember> builder)
    {
        builder.ToTable("CompanyMembers");

        builder.HasKey(m => m.Id);

        builder.HasIndex(m => new { m.CompanyId, m.UserId })
            .IsUnique();

        builder.Property(m => m.IsActive)
            .HasDefaultValue(true);

        builder.Property(m => m.IsPrimary)
            .HasDefaultValue(false);

        builder.HasOne(m => m.User)
            .WithMany()
            .HasForeignKey(m => m.UserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasQueryFilter(m => !m.Company.IsDeleted);
    }
}

public class VerificationDocumentConfiguration : IEntityTypeConfiguration<VerificationDocument>
{
    public void Configure(EntityTypeBuilder<VerificationDocument> builder)
    {
        builder.ToTable("VerificationDocuments");

        builder.HasKey(d => d.Id);

        builder.Property(d => d.FileName)
            .HasMaxLength(255)
            .IsRequired();

        builder.Property(d => d.StorageKey)
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(d => d.ContentType)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(d => d.RejectionReason)
            .HasMaxLength(500);

        builder.HasOne(d => d.ReviewedByUser)
            .WithMany()
            .HasForeignKey(d => d.ReviewedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(d => d.UploadedByUser)
            .WithMany()
            .HasForeignKey(d => d.UploadedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasQueryFilter(d => !d.Company.IsDeleted);
    }
}

public class VerificationDecisionConfiguration : IEntityTypeConfiguration<VerificationDecision>
{
    public void Configure(EntityTypeBuilder<VerificationDecision> builder)
    {
        builder.ToTable("VerificationDecisions");

        builder.HasKey(d => d.Id);

        builder.Property(d => d.Reason)
            .HasMaxLength(1000);

        builder.Property(d => d.Level)
            .HasConversion<int?>();

        builder.Property(d => d.DecidedAtUtc)
            .IsRequired();

        builder.HasOne(d => d.Company)
            .WithMany(c => c.VerificationDecisions)
            .HasForeignKey(d => d.CompanyId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(d => d.ReviewedByUser)
            .WithMany()
            .HasForeignKey(d => d.ReviewedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasQueryFilter(d => !d.Company.IsDeleted);
    }
}

public class SupplierFieldVisitConfiguration : IEntityTypeConfiguration<SupplierFieldVisit>
{
    public void Configure(EntityTypeBuilder<SupplierFieldVisit> builder)
    {
        builder.ToTable("SupplierFieldVisits");
        builder.HasKey(v => v.Id);
        builder.Property(v => v.Status).HasConversion<int>();
        builder.Property(v => v.PhotoStorageKey).HasMaxLength(500);
        builder.Property(v => v.PhotoContentType).HasMaxLength(100);
        builder.Property(v => v.Latitude).HasPrecision(9, 6);
        builder.Property(v => v.Longitude).HasPrecision(9, 6);
        builder.HasOne(v => v.Company).WithMany(c => c.FieldVisits).HasForeignKey(v => v.CompanyId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(v => new { v.CompanyId, v.Status });
        builder.HasQueryFilter(v => !v.Company.IsDeleted);
    }
}

public class SupplierFieldVisitCheckConfiguration : IEntityTypeConfiguration<SupplierFieldVisitCheck>
{
    public void Configure(EntityTypeBuilder<SupplierFieldVisitCheck> builder)
    {
        builder.ToTable("SupplierFieldVisitChecks");
        builder.HasKey(c => c.Id);
        builder.Property(c => c.Point).HasConversion<int>();
        builder.Property(c => c.Value).HasMaxLength(300);
        builder.Property(c => c.CheckedByName).HasMaxLength(200).IsRequired();
        builder.HasOne(c => c.Visit).WithMany(v => v.Checks).HasForeignKey(c => c.VisitId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(c => c.CheckedByUser).WithMany().HasForeignKey(c => c.CheckedByUserId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(c => new { c.VisitId, c.Point }).IsUnique();
        builder.HasQueryFilter(c => !c.Visit.Company.IsDeleted);
    }
}

public class CompanyPhotoConfiguration : IEntityTypeConfiguration<CompanyPhoto>
{
    public void Configure(EntityTypeBuilder<CompanyPhoto> builder)
    {
        builder.ToTable("CompanyPhotos");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.StorageKey).IsRequired().HasMaxLength(300);
        builder.Property(p => p.ContentType).IsRequired().HasMaxLength(100);
        builder.HasIndex(p => new { p.CompanyId, p.Kind, p.SortOrder });
        builder.HasOne(p => p.Company).WithMany().HasForeignKey(p => p.CompanyId).OnDelete(DeleteBehavior.Cascade);
    }
}
