using DealZone.Application.Common.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

[Tags("Profile Avatars")]
[Route("api/v1/avatars")]
public sealed class AvatarsController(IAvatarReader reader) : ApiControllerBase
{
    /// <summary>Retrieve a profile picture by its opaque version key.</summary>
    [AllowAnonymous]
    [HttpGet("{key:guid}")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [Produces("image/webp")]
    [ProducesResponseType<FileContentResult>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Get(Guid key, CancellationToken cancellationToken)
    {
        var image = await reader.FindAsync(key, cancellationToken);
        return image == null ? NotFound() : File(image, "image/webp");
    }
}
