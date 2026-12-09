using DealZone.Domain.Notifications;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace DealZone.Infrastructure.Persistence.Configurations;

public class NotificationConfigurations : IEntityTypeConfiguration<Notification>
{
    public void Configure(EntityTypeBuilder<Notification> builder)
    {
        builder.Property(n => n.TemplateKey).HasMaxLength(100);
        builder.Property(n => n.TemplateArgsJson).HasMaxLength(2000);

        builder.ToTable("Notifications");

        builder.HasKey(n => n.Id);

        builder.Property(n => n.Title)
            .IsRequired()
            .HasMaxLength(200);

        builder.Property(n => n.Message)
            .IsRequired()
            .HasMaxLength(2000);

        builder.Property(n => n.RelatedEntityType)
            .HasMaxLength(50);

        builder.Property(n => n.IdempotencyKey)
            .HasMaxLength(150);

        builder.HasOne(n => n.User)
            .WithMany()
            .HasForeignKey(n => n.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasIndex(n => new { n.UserId, n.IsRead });
        builder.HasIndex(n => new { n.UserId, n.CreatedAtUtc });

        builder.HasIndex(n => new { n.UserId, n.IdempotencyKey })
            .IsUnique()
            .HasFilter("[IdempotencyKey] IS NOT NULL");
    }
}


public class EmailOutboxConfiguration : IEntityTypeConfiguration<EmailOutbox>
{
    public void Configure(EntityTypeBuilder<EmailOutbox> builder)
    {
        builder.ToTable("EmailOutbox");
        builder.HasKey(e => e.Id);
        builder.Property(e => e.EventKey).IsRequired().HasMaxLength(250);
        builder.Property(e => e.TemplateKey).HasMaxLength(100);
        builder.Property(e => e.TemplateArgsJson).HasMaxLength(2000);
        builder.Property(e => e.LinkPath).IsRequired().HasMaxLength(200);
        builder.Property(e => e.LastError).HasMaxLength(500);

        // The same event is never e-mailed twice to the same user.
        builder.HasIndex(e => e.EventKey).IsUnique();
        builder.HasIndex(e => new { e.Status, e.NextAttemptAtUtc });
    }
}
