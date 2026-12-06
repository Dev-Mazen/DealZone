namespace DealZone.Domain.Identity;

public sealed class UserAvatar
{
    public Guid UserId { get; set; }
    public byte[] Image { get; set; } = [];
}
