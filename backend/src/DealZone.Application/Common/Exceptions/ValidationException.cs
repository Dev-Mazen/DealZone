using FluentValidation.Results;

namespace DealZone.Application.Common.Exceptions;

public class ValidationException : Exception
{
    public IDictionary<string, string[]> Errors { get; }

    /// <summary>Language-neutral codes per field (i18n keys); empty when a rule has no code.</summary>
    public IDictionary<string, string[]> ErrorCodes { get; private set; } = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);

    public ValidationException()
        : base("One or more validation failures have occurred.")
    {
        Errors = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
    }

    public ValidationException(string message)
        : base(message)
    {
        Errors = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
    }

    public ValidationException(IEnumerable<ValidationFailure> failures)
        : this()
    {
        Errors = failures
            .GroupBy(e => e.PropertyName, e => e.ErrorMessage)
            .ToDictionary(
                failureGroup => failureGroup.Key,
                failureGroup => failureGroup.ToArray(),
                StringComparer.OrdinalIgnoreCase);
        ErrorCodes = failures
            .Where(e => !string.IsNullOrEmpty(e.ErrorCode) && e.ErrorCode.Contains('.'))
            .GroupBy(e => e.PropertyName, e => e.ErrorCode)
            .ToDictionary(g => g.Key, g => g.Distinct().ToArray(), StringComparer.OrdinalIgnoreCase);
    }

    public ValidationException(string propertyName, string errorMessage, string? errorCode = null)
        : this()
    {
        Errors = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
        {
            { propertyName, [errorMessage] }
        };
        if (!string.IsNullOrEmpty(errorCode))
            ErrorCodes[propertyName] = [errorCode];
    }
}

