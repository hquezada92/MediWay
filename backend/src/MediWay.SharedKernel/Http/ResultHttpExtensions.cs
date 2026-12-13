using MediWay.SharedKernel.Common.Results;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace MediWay.SharedKernel.Http;

/// <summary>Translates a <see cref="Result"/>/<see cref="Result{T}"/> into an HTTP response.</summary>
public static class ResultHttpExtensions
{
    public static IResult ToHttp(this Result result) =>
        result.IsSuccess ? Results.Ok() : ToProblem(result);

    public static IResult ToHttp<T>(this Result<T> result) =>
        result.IsSuccess ? Results.Ok(result.Value) : ToProblem(result);

    private static IResult ToProblem(Result result)
    {
        var status = MapStatus(result);
        var problem = new ProblemDetails
        {
            Status = status,
            Detail = result.Errors.FirstOrDefault()?.Message ?? "Request failed.",
        };
        problem.Extensions["errors"] = result.Errors.ToArray();

        return Results.Json(problem, statusCode: status);
    }

    private static int MapStatus(Result result)
    {
        var code = result.Errors.FirstOrDefault()?.Code;
        return code switch
        {
            "not_found" => StatusCodes.Status404NotFound,
            "forbidden" => StatusCodes.Status403Forbidden,
            "unauthorized" => StatusCodes.Status401Unauthorized,
            "conflict" => StatusCodes.Status409Conflict,
            _ => StatusCodes.Status400BadRequest,
        };
    }
}
