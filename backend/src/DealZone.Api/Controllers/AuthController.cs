using DealZone.Api.Options;
using DealZone.Application.Auth.DTOs;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Validation;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace DealZone.Api.Controllers;

[Tags("Authentication")]
[Route("api/v1/auth")]
public class AuthController : ApiControllerBase
{
    private readonly IAuthService _authService;

    public AuthController(IAuthService authService)
    {
        _authService = authService;
    }

    [EnableRateLimiting(RateLimitPolicies.AuthRegister)]
    [HttpPost("register")]
    public async Task<IActionResult> Register(
        [FromBody] RegisterRequest request,
        [FromServices] IValidator<RegisterRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        var response = await _authService.RegisterAsync(request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, response);
    }

    [EnableRateLimiting(RateLimitPolicies.AuthLogin)]
    [HttpPost("login")]
    public async Task<IActionResult> Login(
        [FromBody] LoginRequest request,
        [FromServices] IValidator<LoginRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        var ipAddress = HttpContext.Connection.RemoteIpAddress?.ToString();
        var response = await _authService.LoginAsync(request, ipAddress, cancellationToken);
        return Ok(response);
    }

    [HttpPost("refresh")]
    public async Task<IActionResult> Refresh(
        [FromBody] RefreshTokenRequest request,
        [FromServices] IValidator<RefreshTokenRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        var ipAddress = HttpContext.Connection.RemoteIpAddress?.ToString();
        var response = await _authService.RefreshTokenAsync(request, ipAddress, cancellationToken);
        return Ok(response);
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout(
        [FromBody] RefreshTokenRequest? request,
        CancellationToken cancellationToken)
    {
        var ipAddress = HttpContext.Connection.RemoteIpAddress?.ToString();
        await _authService.LogoutAsync(request?.RefreshToken, ipAddress, cancellationToken);
        return Ok(new { message = "Logged out successfully." });
    }

    [HttpPost("confirm-email")]
    public async Task<IActionResult> ConfirmEmail(
        [FromBody] ConfirmEmailRequest request,
        [FromServices] IValidator<ConfirmEmailRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        await _authService.ConfirmEmailAsync(request, cancellationToken);
        return Ok(new { message = "Email confirmed successfully. You can now log in." });
    }

    [HttpPost("confirm-email-code")]
    public async Task<IActionResult> ConfirmEmailCode(
        [FromBody] ConfirmEmailCodeRequest request,
        [FromServices] IValidator<ConfirmEmailCodeRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        await _authService.ConfirmEmailCodeAsync(request, cancellationToken);
        return Ok(new { message = "Email confirmed successfully. You can now log in." });
    }

    [HttpPost("confirm-email-link")]
    public async Task<IActionResult> ConfirmEmailLink(
        [FromBody] ConfirmEmailLinkRequest request,
        [FromServices] IValidator<ConfirmEmailLinkRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        await _authService.ConfirmEmailLinkAsync(request, cancellationToken);
        return Ok(new { message = "Email confirmed successfully. You can now log in." });
    }

    [EnableRateLimiting(RateLimitPolicies.AuthResendConfirmation)]
    [HttpPost("resend-confirmation")]
    public async Task<IActionResult> ResendConfirmation(
        [FromBody] ResendConfirmationRequest request,
        [FromServices] IValidator<ResendConfirmationRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        var ipAddress = HttpContext.Connection.RemoteIpAddress?.ToString();
        await _authService.ResendConfirmationAsync(request, ipAddress, cancellationToken);
        return Ok(new { message = "If the account exists and is unconfirmed, a new confirmation email has been dispatched." });
    }

    [EnableRateLimiting(RateLimitPolicies.AuthPassword)]
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword(
        [FromBody] ForgotPasswordRequest request,
        [FromServices] IValidator<ForgotPasswordRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        await _authService.ForgotPasswordAsync(request, cancellationToken);
        return Ok(new { message = "If the account exists, a password reset link has been dispatched." });
    }

    [EnableRateLimiting(RateLimitPolicies.AuthPassword)]
    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword(
        [FromBody] ResetPasswordRequest request,
        [FromServices] IValidator<ResetPasswordRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        await _authService.ResetPasswordAsync(request, cancellationToken);
        return Ok(new { message = "Password reset successfully. You may now log in with your new password." });
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<IActionResult> GetCurrentUserProfile(CancellationToken cancellationToken)
    {
        var profile = await _authService.GetCurrentUserProfileAsync(cancellationToken);
        return Ok(profile);
    }

    [Authorize]
    [HttpPut("profile")]
    [Consumes("application/json")]
    public async Task<IActionResult> UpdateProfile(
        [FromBody] UpdateProfileRequest request,
        [FromServices] IValidator<UpdateProfileRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        var profile = await _authService.UpdateUserProfileAsync(request, cancellationToken);
        return Ok(profile);
    }

    /// <summary>Update your own profile and optionally replace or remove its picture.</summary>
    [Authorize]
    [HttpPut("profile/avatar")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(6 * 1024 * 1024)]
    [EnableRateLimiting(RateLimitPolicies.AuthPassword)]
    [ProducesResponseType<UserProfileResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> UpdateProfileWithAvatar(
        [FromForm] string fullName, [FromForm] string? phoneNumber,
        [FromForm] string? preferredLanguage, [FromForm] bool removeAvatar,
        IFormFile? avatar,
        [FromServices] IValidator<UpdateProfileRequest> validator,
        CancellationToken cancellationToken)
    {
        var request = new UpdateProfileRequest(fullName, phoneNumber, preferredLanguage);
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        await using var stream = avatar?.OpenReadStream();
        return Ok(await _authService.UpdateProfileAvatarAsync(request, stream, removeAvatar, cancellationToken));
    }
}

