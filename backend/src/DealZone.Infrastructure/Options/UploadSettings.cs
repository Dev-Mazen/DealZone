namespace DealZone.Infrastructure.Options;

/// <summary>Upload limits (configuration section <c>Uploads</c>). Defaults are the limits the site always had.</summary>
public class UploadSettings
{
    public const string SectionName = "Uploads";

    public UploadLimit Verification { get; set; } = new() { MaxBytes = 10 * 1024 * 1024 };
    public UploadLimit Receipt { get; set; } = new() { MaxBytes = 5 * 1024 * 1024 };
    public UploadLimit Avatar { get; set; } = new() { MaxBytes = 5 * 1024 * 1024 };
    public UploadLimit FieldVisit { get; set; } = new() { MaxBytes = 5 * 1024 * 1024 };
    public UploadLimit RfqPhoto { get; set; } = new() { MaxBytes = 5 * 1024 * 1024, MaxCount = 5 };
    public UploadLimit OfferPhoto { get; set; } = new() { MaxBytes = 5 * 1024 * 1024, MaxCount = 5 };
    public UploadLimit ProductImage { get; set; } = new() { MaxBytes = 5 * 1024 * 1024, MaxCount = 5 };
    /// <summary>MaxCount here is the number of workshop photos (the logo is always one).</summary>
    public UploadLimit CompanyPhoto { get; set; } = new() { MaxBytes = 5 * 1024 * 1024, MaxCount = 8 };

    /// <summary>Largest multipart request the API accepts: the biggest per-kind limit (10 MB with the defaults, as before).</summary>
    public long RequestLimitBytes =>
        new[] { Verification.MaxBytes, Receipt.MaxBytes, Avatar.MaxBytes, FieldVisit.MaxBytes, RfqPhoto.MaxBytes, OfferPhoto.MaxBytes, ProductImage.MaxBytes, CompanyPhoto.MaxBytes }.Max();
}

public class UploadLimit
{
    public long MaxBytes { get; set; }
    /// <summary>Most files per owner for photo kinds; 0 when not used.</summary>
    public int MaxCount { get; set; }
}
