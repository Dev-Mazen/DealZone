namespace DealZone.Application.Photos;

/// <summary>One stored photo. The file itself is read from the owner's photo endpoint by <see cref="Id"/>.</summary>
public record PhotoResponse(Guid Id, string ContentType, long SizeBytes, int SortOrder, string? Kind = null);

/// <summary>A photo file ready to stream. The caller owns (and disposes) the stream.</summary>
public record PhotoFile(Stream Content, string ContentType);
