namespace MediWay.SharedKernel.Common.Results;

/// <summary>
/// Response-pattern result for operations that do not return a value. Expected failures are
/// returned as a failed <see cref="Result"/> instead of throwing; unexpected errors still throw.
/// </summary>
public class Result
{
    private static readonly Result SuccessResult = new(true, Array.Empty<ResultError>());

    protected Result(bool isSuccess, IReadOnlyList<ResultError> errors)
    {
        IsSuccess = isSuccess;
        Errors = errors;
    }

    public bool IsSuccess { get; }

    public bool IsFailure => !IsSuccess;

    public IReadOnlyList<ResultError> Errors { get; }

    public static Result Success() => SuccessResult;

    public static Result Failure(IEnumerable<ResultError> errors) =>
        new(false, errors.ToArray());

    public static Result Failure(string code, string message) =>
        new(false, new[] { new ResultError(code, message) });

    public static Result<T> Success<T>(T value) => new(value, true, Array.Empty<ResultError>());

    public static Result<T> Failure<T>(IEnumerable<ResultError> errors) =>
        new(default, false, errors.ToArray());

    public static Result<T> Failure<T>(string code, string message) =>
        new(default, false, new[] { new ResultError(code, message) });
}

/// <summary>Response-pattern result carrying a value on success.</summary>
public sealed class Result<T> : Result
{
    internal Result(T? value, bool isSuccess, IReadOnlyList<ResultError> errors)
        : base(isSuccess, errors)
    {
        Value = value;
    }

    public T? Value { get; }
}
