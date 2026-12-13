using MediWay.SharedKernel.Common.Results;
using Shouldly;

namespace MediWay.UnitTests.SharedKernel;

public class ResultTests
{
    [Fact]
    public void Success_Should_BeSuccessful_WithNoErrors()
    {
        var result = Result.Success();

        result.IsSuccess.ShouldBeTrue();
        result.IsFailure.ShouldBeFalse();
        result.Errors.ShouldBeEmpty();
    }

    [Fact]
    public void Failure_Should_Carry_ErrorCodes()
    {
        var result = Result.Failure("not_found", "Patient not found.");

        result.IsFailure.ShouldBeTrue();
        result.Errors.ShouldContain(e => e.Code == "not_found");
    }

    [Fact]
    public void GenericSuccess_Should_Carry_Value()
    {
        var result = Result.Success(42);

        result.IsSuccess.ShouldBeTrue();
        result.Value.ShouldBe(42);
    }
}
