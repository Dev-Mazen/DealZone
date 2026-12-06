namespace DealZone.Application.Auth.DTOs;

public static class AvatarUrl
{
    public static string? FromKey(Guid? key) =>
        key is Guid id ? $"/api/v1/avatars/{id:D}" : null;
}
