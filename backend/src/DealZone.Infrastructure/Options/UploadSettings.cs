namespace DealZone.Infrastructure.Options;

/// <summary>Upload limits (configuration section <c>Uploads</c>). Defaults are the limits the site always had.</summary>
public class UploadSettings
{
    public const string SectionName = "Uploads";

    public UploadLimit Verification { get; set; } = new() { MaxBytes = 10 * 1024 * 1024 };
    public UploadLimit Receipt { get; set; } = new() { MaxBytes = 5 * 1024 * 1024 };
    public UploadLimit Avatar { get; set; } = new() { MaxBytes = 5 * 1024 * 1024 };
    public UploadLimit FieldVisit { get; set; } = new() { MaxBytes = 5 * 1024 * 1024 };

    /// <summary>Largest multipart request the API accepts: the biggest per-kind limit (10 MB with the defaults, as before).</summary>
    public long RequestLimitBytes =>
        new[] { Verification.MaxBytes, Receipt.MaxBytes, Avatar.MaxBytes, FieldVisit.MaxBytes }.Max();
}

public class UploadLimit
{
    public long MaxBytes { get; set; }
}
