namespace MediWay.Modules.PatientFiles.Application;

/// <summary>
/// Validates uploaded binary magic bytes against the declared MIME type so attackers cannot
/// disguise HTML/SVG/executables behind an allowed <c>Content-Type</c> header.
/// </summary>
public static class FileSignatureValidator
{
    private static readonly byte[] PdfMagic = "%PDF-"u8.ToArray();
    private static readonly byte[] Ole2Magic = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
    private static readonly byte[] ZipMagic = [0x50, 0x4B, 0x03, 0x04];
    private static readonly byte[] PngMagic = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    private static readonly byte[] JpegMagic = [0xFF, 0xD8, 0xFF];

    public static bool Matches(string contentType, ReadOnlySpan<byte> content) =>
        contentType.ToLowerInvariant() switch
        {
            "application/pdf" => content.StartsWith(PdfMagic),
            "application/msword" => content.StartsWith(Ole2Magic),
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document" => content.StartsWith(ZipMagic),
            "image/png" => content.StartsWith(PngMagic),
            "image/jpeg" => content.StartsWith(JpegMagic),
            _ => false,
        };
}
