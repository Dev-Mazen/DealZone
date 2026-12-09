namespace DealZone.Application.Rfqs.DTOs;

/// <summary>One choice of a select / unit-choice field, with its label in both languages.</summary>
public record SpecOption(string Value, string LabelEn, string LabelAr);

/// <summary>
/// One field of a sector spec template. Type is text, number, select or unit (unit-choice).
/// Labels come with both languages so the form never hard-codes sector text.
/// </summary>
public record SpecField(
    string Key,
    string Type,
    bool Required,
    string LabelEn,
    string LabelAr,
    IReadOnlyList<SpecOption>? Options = null);

public record SectorSpecTemplate(
    Guid SectorId,
    string SectorCode,
    bool IsOpen,
    IReadOnlyList<SpecField> Fields);

public interface ISectorSpecTemplateService
{
    /// <summary>Templates per sector. Public callers get open sectors only; the admin sees all of them.</summary>
    Task<IReadOnlyList<SectorSpecTemplate>> ListAsync(bool includeClosed, CancellationToken cancellationToken = default);
}
