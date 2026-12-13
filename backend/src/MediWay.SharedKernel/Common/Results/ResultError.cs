namespace MediWay.SharedKernel.Common.Results;

/// <summary>A single, machine-readable failure with a <see cref="Code"/> and human message.</summary>
/// <param name="Code">Stable error code (e.g. "validation.failed", "not_found").</param>
/// <param name="Message">Human-readable description.</param>
public sealed record ResultError(string Code, string Message);
