using DealZone.Application.Common.Interfaces;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace DealZone.Infrastructure.Services;

internal sealed class AvatarReader(DealZoneDbContext db) : IAvatarReader
{
    public Task<byte[]?> FindAsync(Guid key, CancellationToken cancellationToken) =>
        (from user in db.Users
         join avatar in db.UserAvatars on user.Id equals avatar.UserId
         where user.IsActive && user.AvatarKey == key
         select avatar.Image).SingleOrDefaultAsync(cancellationToken);
}
