using DealZone.Application.Auth.DTOs;

namespace DealZone.Application.Common.Interfaces;

public interface IAuthService
{
    Task<RegisterResponse> RegisterAsync(RegisterRequest request, CancellationToken cancellationToken = default);
    Task<AuthResponse> LoginAsync(LoginRequest request, string? ipAddress, CancellationToken cancellationToken = default);
    Task<AuthResponse> RefreshTokenAsync(RefreshTokenRequest request, string? ipAddress, CancellationToken cancellationToken = default);
    Task LogoutAsync(string? refreshToken, string? ipAddress, CancellationToken cancellationToken = default);
    Task ConfirmEmailAsync(ConfirmEmailRequest request, CancellationToken cancellationToken = default);
    Task ConfirmEmailCodeAsync(ConfirmEmailCodeRequest request, CancellationToken cancellationToken = default);
    Task ConfirmEmailLinkAsync(ConfirmEmailLinkRequest request, CancellationToken cancellationToken = default);
    Task ResendConfirmationAsync(ResendConfirmationRequest request, string? ipAddress = null, CancellationToken cancellationToken = default);
    Task ForgotPasswordAsync(ForgotPasswordRequest request, CancellationToken cancellationToken = default);
    Task ResetPasswordAsync(ResetPasswordRequest request, CancellationToken cancellationToken = default);
    Task<UserProfileResponse> GetCurrentUserProfileAsync(CancellationToken cancellationToken = default);
    Task<UserProfileResponse> UpdateUserProfileAsync(UpdateProfileRequest request, CancellationToken cancellationToken = default);
    Task<UserProfileResponse> UpdateProfileAvatarAsync(UpdateProfileRequest request, Stream? image, bool removeAvatar, CancellationToken cancellationToken);
}

