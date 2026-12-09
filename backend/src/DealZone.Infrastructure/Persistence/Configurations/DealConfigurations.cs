using DealZone.Domain.Deals;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace DealZone.Infrastructure.Persistence.Configurations;

public class DealConfiguration : IEntityTypeConfiguration<Deal>
{
    public void Configure(EntityTypeBuilder<Deal> builder)
    {
        builder.ToTable("Deals");

        builder.HasKey(d => d.Id);

        builder.Property(d => d.DealNumber)
            .HasMaxLength(30)
            .IsRequired();

        builder.HasIndex(d => d.DealNumber)
            .IsUnique();

        builder.HasIndex(d => d.OfferId)
            .IsUnique()
            .HasFilter("[OfferId] IS NOT NULL");

        builder.HasIndex(d => d.RfqId)
            .IsUnique()
            .HasFilter("[RfqId] IS NOT NULL");

        builder.HasIndex(d => d.DirectPurchaseId)
            .IsUnique()
            .HasFilter("[DirectPurchaseId] IS NOT NULL");

        builder.HasIndex(d => d.ProductNegotiationId)
            .IsUnique()
            .HasFilter("[ProductNegotiationId] IS NOT NULL");

        builder.Property(d => d.AgreedPrice)
            .HasPrecision(18, 2)
            .IsRequired();

        builder.Property(d => d.DepositPercent).HasPrecision(5, 2);

        builder.Property(d => d.Currency)
            .HasMaxLength(3)
            .HasDefaultValue("EGP")
            .IsRequired();

        builder.Property(d => d.CancellationReason)
            .HasMaxLength(500);

        builder.Property(d => d.CancellationRequestReason)
            .HasMaxLength(500);

        builder.Property(d => d.DeliveryTerms)
            .HasMaxLength(500);

        builder.Property(d => d.CommercialTermsSnapshotJson)
            .IsRequired();

        builder.Property(d => d.CreatedBy)
            .HasMaxLength(100);

        builder.Property(d => d.LastModifiedBy)
            .HasMaxLength(100);

        builder.Property(d => d.RowVersion)
            .IsRowVersion();

        builder.HasIndex(d => d.BuyerCompanyId);
        builder.HasIndex(d => d.SupplierCompanyId);
        builder.HasIndex(d => d.Status);

        builder.HasOne(d => d.Rfq)
            .WithMany()
            .HasForeignKey(d => d.RfqId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(d => d.Offer)
            .WithMany()
            .HasForeignKey(d => d.OfferId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(d => d.DirectPurchase)
            .WithOne(dp => dp.Deal)
            .HasForeignKey<Deal>(d => d.DirectPurchaseId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(d => d.ProductNegotiation)
            .WithOne(pn => pn.Deal)
            .HasForeignKey<Deal>(d => d.ProductNegotiationId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(d => d.BuyerCompany)
            .WithMany()
            .HasForeignKey(d => d.BuyerCompanyId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(d => d.SupplierCompany)
            .WithMany()
            .HasForeignKey(d => d.SupplierCompanyId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasMany(d => d.Disputes)
            .WithOne(dp => dp.Deal)
            .HasForeignKey(dp => dp.DealId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class OrderStatusHistoryConfiguration : IEntityTypeConfiguration<OrderStatusHistory>
{
    public void Configure(EntityTypeBuilder<OrderStatusHistory> builder)
    {
        builder.ToTable("OrderStatusHistory");
        builder.HasKey(h => h.Id);
        // Ids are set in code (BaseEntity); rows added through Deal.StatusHistory must be tracked as Added, not Modified.
        builder.Property(h => h.Id).ValueGeneratedNever();
        builder.Property(h => h.Note).HasMaxLength(300);
        builder.HasOne(h => h.Deal)
            .WithMany(d => d.StatusHistory)
            .HasForeignKey(h => h.DealId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(h => new { h.DealId, h.ChangedAtUtc });
    }
}

public class PaymentReceiptConfiguration : IEntityTypeConfiguration<PaymentReceipt>
{
    public void Configure(EntityTypeBuilder<PaymentReceipt> builder)
    {
        builder.ToTable("PaymentReceipts");
        builder.HasKey(r => r.Id);
        builder.Property(r => r.Id).ValueGeneratedNever();
        builder.Property(r => r.Amount).HasPrecision(18, 2);
        builder.Property(r => r.ExpectedAmount).HasPrecision(18, 2);
        builder.Property(r => r.Currency).HasMaxLength(3).IsRequired();
        builder.Property(r => r.TransactionReference).HasMaxLength(64);
        builder.Property(r => r.StorageKey).HasMaxLength(500).IsRequired();
        builder.Property(r => r.FileName).HasMaxLength(255).IsRequired();
        builder.Property(r => r.ContentType).HasMaxLength(100).IsRequired();
        builder.Property(r => r.NotReceivedReason).HasMaxLength(500);
        // Financial records are never deleted with the deal.
        builder.HasOne(r => r.Deal)
            .WithMany(d => d.Receipts)
            .HasForeignKey(r => r.DealId)
            .OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(r => new { r.DealId, r.Kind, r.Status });
    }
}

public class PurchaseOrderConfiguration : IEntityTypeConfiguration<PurchaseOrder>
{
    public void Configure(EntityTypeBuilder<PurchaseOrder> builder)
    {
        builder.ToTable("PurchaseOrders");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).ValueGeneratedNever();
        builder.Property(p => p.Number).HasMaxLength(32).IsRequired();
        builder.Property(p => p.CancellationReason).HasMaxLength(300);
        builder.Property(p => p.SnapshotJson).IsRequired();
        builder.HasIndex(p => p.Number).IsUnique();
        builder.HasIndex(p => p.Sequence).IsUnique();
        // At most one active PO per deal.
        builder.HasIndex(p => p.DealId).IsUnique().HasFilter("[Status] = 1");
        builder.HasOne(p => p.Deal)
            .WithMany(d => d.PurchaseOrders)
            .HasForeignKey(p => p.DealId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}

public class DocumentCounterConfiguration : IEntityTypeConfiguration<DocumentCounter>
{
    public void Configure(EntityTypeBuilder<DocumentCounter> builder)
    {
        builder.ToTable("DocumentCounters");
        builder.HasKey(c => c.Name);
        builder.Property(c => c.Name).HasMaxLength(50);
        // Optimistic concurrency: UPDATE ... WHERE Value = @old, so two requests can't take the same number.
        builder.Property(c => c.Value).IsConcurrencyToken();
    }
}

public class DisputeEvidenceConfiguration : IEntityTypeConfiguration<DisputeEvidence>
{
    public void Configure(EntityTypeBuilder<DisputeEvidence> builder)
    {
        builder.ToTable("DisputeEvidence");
        builder.HasKey(e => e.Id);
        builder.Property(e => e.Note).HasMaxLength(1000);
        builder.Property(e => e.StorageKey).HasMaxLength(500).IsRequired();
        builder.Property(e => e.FileName).HasMaxLength(260).IsRequired();
        builder.Property(e => e.ContentType).HasMaxLength(100).IsRequired();
        builder.HasIndex(e => e.DisputeId);

        builder.HasOne(e => e.UploadedByCompany)
            .WithMany()
            .HasForeignKey(e => e.UploadedByCompanyId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}

public class DealDisputeConfiguration : IEntityTypeConfiguration<DealDispute>
{
    public void Configure(EntityTypeBuilder<DealDispute> builder)
    {
        builder.ToTable("DealDisputes");

        builder.HasKey(dp => dp.Id);

        builder.Property(dp => dp.Reason)
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(dp => dp.Description)
            .HasMaxLength(2000)
            .IsRequired();

        builder.Property(dp => dp.ResolutionNotes)
            .HasMaxLength(2000);

        builder.Property(dp => dp.ResponseNote)
            .HasMaxLength(2000);

        builder.HasIndex(dp => dp.DealId);
        builder.HasIndex(dp => dp.Status);

        builder.HasMany(dp => dp.Evidence)
            .WithOne(e => e.Dispute)
            .HasForeignKey(e => e.DisputeId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(dp => dp.OpenedByCompany)
            .WithMany()
            .HasForeignKey(dp => dp.OpenedByCompanyId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(dp => dp.OpenedByUser)
            .WithMany()
            .HasForeignKey(dp => dp.OpenedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(dp => dp.ResolvedByUser)
            .WithMany()
            .HasForeignKey(dp => dp.ResolvedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
