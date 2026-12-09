using DealZone.Domain.Geography;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace DealZone.Infrastructure.Persistence.Configurations;

public class GovernorateConfiguration : IEntityTypeConfiguration<Governorate>
{
    public void Configure(EntityTypeBuilder<Governorate> builder)
    {
        builder.ToTable("Governorates");
        builder.HasKey(g => g.Code);
        builder.Property(g => g.Code).HasMaxLength(50);
        builder.Property(g => g.NameAr).HasMaxLength(100).IsRequired();
        builder.Property(g => g.NameEn).HasMaxLength(100).IsRequired();
        builder.Property(g => g.CountryCode).HasMaxLength(2).IsRequired().HasDefaultValue("EG");
        builder.Property(g => g.IsActive).HasDefaultValue(true);
        builder.Property(g => g.Aliases).HasMaxLength(300);
        builder.HasIndex(g => new { g.CountryCode, g.IsActive, g.SortOrder });

        builder.HasData(GovernorateSeed.Egypt.Select(g => new
        {
            g.Code, g.NameAr, g.NameEn, g.CountryCode, g.IsActive, g.SortOrder, g.Aliases,
        }));
    }
}
