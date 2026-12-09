using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Common;

namespace DealZone.Application.Common.Validation;

/// <summary>A governorate value is valid when it maps to an active row of the Governorates table.</summary>
public static class GovernorateRule
{
    public const string InvalidMessage = "Choose a governorate from the list.";

    /// <param name="directory">The table (via DI). Null only when a validator is built by hand (tests): the seed list is used.</param>
    public static bool IsKnown(IGovernorateDirectory? directory, string? value) =>
        directory is null ? EgyptGovernorates.IsValid(value) : directory.Resolve(value) is { IsActive: true };
}
