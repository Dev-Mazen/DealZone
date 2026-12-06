namespace DealZone.Application.Common.Interfaces;

public interface IAvatarReader
{
    Task<byte[]?> FindAsync(Guid key, CancellationToken cancellationToken);
}
