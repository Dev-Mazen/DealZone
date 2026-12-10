using DealZone.Domain.Deals;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace DealZone.Infrastructure.Persistence.Configurations;

public class CommissionSettingConfiguration : IEntityTypeConfiguration<CommissionSetting>
{
    public void Configure(EntityTypeBuilder<CommissionSetting> builder)
    {
        builder.ToTable("CommissionSettings");
        builder.HasKey(x => x.Id);
        // Nullable, no default values: nothing is decided yet.
        builder.Property(x => x.RatePercent).HasPrecision(5, 2);
        builder.Property(x => x.MinAmount).HasPrecision(18, 2);
        builder.Property(x => x.MaxAmount).HasPrecision(18, 2);
        builder.Property(x => x.VatRegistered).HasDefaultValue(false);
        builder.Property(x => x.VatRatePercent).HasPrecision(5, 2);
    }
}

public class CommissionSettingAuditConfiguration : IEntityTypeConfiguration<CommissionSettingAudit>
{
    public void Configure(EntityTypeBuilder<CommissionSettingAudit> builder)
    {
        builder.ToTable("CommissionSettingAudits");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.BeforeJson).HasMaxLength(2000).IsRequired();
        builder.Property(x => x.AfterJson).HasMaxLength(2000).IsRequired();
        builder.HasIndex(x => x.ChangedAtUtc);
    }
}

public class CommissionRecordConfiguration : IEntityTypeConfiguration<CommissionRecord>
{
    public void Configure(EntityTypeBuilder<CommissionRecord> builder)
    {
        builder.ToTable("CommissionRecords");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.DealValue).HasPrecision(18, 2);
        builder.Property(x => x.Currency).HasMaxLength(10).IsRequired();
        builder.Property(x => x.RatePercent).HasPrecision(5, 2);
        builder.Property(x => x.MinAmount).HasPrecision(18, 2);
        builder.Property(x => x.MaxAmount).HasPrecision(18, 2);
        builder.Property(x => x.CommissionAmount).HasPrecision(18, 2);
        builder.HasOne(x => x.Deal).WithMany().HasForeignKey(x => x.DealId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.DealId).IsUnique();
        builder.HasIndex(x => x.SupplierCompanyId);
    }
}
