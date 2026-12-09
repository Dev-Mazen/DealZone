using DealZone.Application.Common.Interfaces;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace DealZone.Api.Infrastructure;

/// <summary>
/// Returns 404 Not Found when the named feature flag is OFF, so a hidden feature
/// is unreachable through the API and not only hidden in the UI.
/// Runs as a resource filter: before model binding and validation.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class RequireFeatureAttribute : Attribute, IAsyncResourceFilter
{
    public RequireFeatureAttribute(string featureName)
    {
        FeatureName = featureName;
    }

    public string FeatureName { get; }

    public async Task OnResourceExecutionAsync(ResourceExecutingContext context, ResourceExecutionDelegate next)
    {
        var flags = context.HttpContext.RequestServices.GetService(typeof(IFeatureFlags)) as IFeatureFlags;

        if (flags is null || !flags.IsEnabled(FeatureName))
        {
            context.Result = new NotFoundObjectResult(new ProblemDetails
            {
                Status = StatusCodes.Status404NotFound,
                Title = "Not Found",
                Detail = "The requested resource was not found.",
                Extensions = { ["code"] = DealZone.Domain.Exceptions.ErrorCodes.FeatureDisabled },
                Instance = context.HttpContext.Request.Path,
            });
            return;
        }

        await next();
    }
}
