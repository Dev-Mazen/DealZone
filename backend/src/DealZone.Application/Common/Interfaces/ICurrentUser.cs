namespace DealZone.Application.Common.Interfaces;

public interface ICurrentUser
{
    Guid? Id { get; }
    Guid? CompanyId { get; }
    string? Email { get; }
    string? Role { get; }
    bool IsAuthenticated { get; }
    bool IsSystemAdmin { get; }

    /// <summary>UI language of the current request ("ar" or "en"), from Accept-Language. Defaults to Arabic.</summary>
    string Language => "ar";
}

