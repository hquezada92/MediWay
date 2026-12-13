namespace MediWay.SharedKernel.Domain;

/// <summary>
/// Marks a string property whose value must be encrypted at rest (field-level PII encryption).
/// The DbContext applies an AES-GCM value converter to any property carrying this attribute,
/// keeping encryption policy declarative and module-agnostic.
/// </summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class EncryptedAttribute : Attribute
{
}
