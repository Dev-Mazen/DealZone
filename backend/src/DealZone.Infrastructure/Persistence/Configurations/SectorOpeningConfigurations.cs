using DealZone.Domain.Companies;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace DealZone.Infrastructure.Persistence.Configurations;

public class SectorOpenNoticeConfiguration : IEntityTypeConfiguration<SectorOpenNotice>
{
    public void Configure(EntityTypeBuilder<SectorOpenNotice> builder)
    {
        builder.ToTable("SectorOpenNotices");
        builder.HasKey(x => x.Id);
        builder.HasIndex(x => new { x.SectorId, x.CompanyId }).IsUnique();
        builder.HasOne<DealZone.Domain.Catalog.MaterialCategory>().WithMany().HasForeignKey(x => x.SectorId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class SectorGateAuditConfiguration : IEntityTypeConfiguration<SectorGateAudit>
{
    public void Configure(EntityTypeBuilder<SectorGateAudit> builder)
    {
        builder.ToTable("SectorGateAudits");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.ChangedByEmail).HasMaxLength(256);
        builder.HasIndex(x => new { x.SectorId, x.ChangedAtUtc });
        builder.HasOne<DealZone.Domain.Catalog.MaterialCategory>().WithMany().HasForeignKey(x => x.SectorId).OnDelete(DeleteBehavior.Restrict);
    }
}
