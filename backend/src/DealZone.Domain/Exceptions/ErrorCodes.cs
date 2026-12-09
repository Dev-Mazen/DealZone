namespace DealZone.Domain.Exceptions;

/// <summary>
/// Stable, language-neutral error codes returned in ProblemDetails as <c>code</c> (and <c>errorCodes</c>
/// for validation). The frontend translates them through its i18n files (the code is the i18n key),
/// so API errors show in Arabic or English. The English message stays as a fallback.
/// </summary>
public static class ErrorCodes
{
    public const string DataKey = "dz.code";

    public const string VerificationFileMissing = "verification.fileMissing";
    public const string VerificationDocumentsRequired = "verification.documentsRequired";
    public const string VerificationDocumentFileMissing = "verification.documentFileMissing";

    public const string PhoneRequired = "phone.required";
    public const string PhoneInvalid = "phone.invalid";

    public const string NegotiationNoteTooLong = "negotiation.note.tooLong";
    public const string NegotiationNoteContact = "negotiation.note.contact";

    public const string FeatureDisabled = "feature.disabled";

    /// <summary>Attaches a code to any exception; the global handler copies it to the response.</summary>
    public static TException WithCode<TException>(this TException exception, string code) where TException : Exception
    {
        exception.Data[DataKey] = code;
        return exception;
    }

    public static string? GetCode(this Exception exception) => exception.Data[DataKey] as string;
}
