using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

[ApiController]
[Route("api/v1/[controller]")]
public abstract class ApiControllerBase : ControllerBase
{
    /// <summary>
    /// P2 D-04: an old write endpoint that was replaced. 410 Gone with a stable code and the path that replaces it.
    /// Reads and the tables behind them are untouched.
    /// </summary>
    protected IActionResult EndpointMoved(string replacement) => StatusCode(StatusCodes.Status410Gone, new ProblemDetails
    {
        Status = StatusCodes.Status410Gone,
        Title = "Endpoint moved",
        Detail = $"This endpoint was closed. Use {replacement} instead.",
        Instance = Request.Path,
        Extensions = { ["code"] = DealZone.Domain.Exceptions.ErrorCodes.ShippingEndpointMoved, ["replacement"] = replacement },
    });
}

