using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using MediWay.Infrastructure.Identity;
using MediWay.Modules.Identity.Services;
using MediWay.SharedKernel.Common.Paging;
using MediWay.SharedKernel.Security;
using Microsoft.Extensions.Options;
using Shouldly;

namespace MediWay.UnitTests.Identity;

public class JwtTokenGeneratorTests
{
    private static JwtTokenGenerator CreateGenerator() =>
        new(Options.Create(new JwtOptions
        {
            Issuer = "MediWay",
            Audience = "MediWay",
            Key = "unit-test-signing-key-0123456789abcdef",
            AccessTokenMinutes = 30,
        }));

    private static ApplicationUser NewUser(Guid? tenantId) => new()
    {
        Id = Guid.NewGuid(),
        UserName = "doc@clinic.local",
        Email = "doc@clinic.local",
        TenantId = tenantId,
    };

    [Fact]
    public void AccessToken_Should_Carry_TenantAndRoleClaims()
    {
        var tenantId = Guid.NewGuid();
        var token = CreateGenerator().GenerateAccessToken(NewUser(tenantId), ["Doctor"]);

        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(token);
        jwt.Claims.ShouldContain(c => c.Type == MediWayClaims.TenantId && c.Value == tenantId.ToString());
        jwt.Claims.ShouldContain(c => c.Type == ClaimTypes.Role && c.Value == "Doctor");
        jwt.Issuer.ShouldBe("MediWay");
        jwt.Audiences.ShouldContain("MediWay");
    }

    [Fact]
    public void AccessToken_ForAppAdmin_Should_Omit_TenantClaim()
    {
        var token = CreateGenerator().GenerateAccessToken(NewUser(tenantId: null), [MediWayRoles.AppAdmin]);

        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(token);
        jwt.Claims.ShouldNotContain(c => c.Type == MediWayClaims.TenantId);
        jwt.Claims.ShouldContain(c => c.Type == ClaimTypes.Role && c.Value == MediWayRoles.AppAdmin);
    }
}

public class PagedResultTests
{
    [Fact]
    public void Computes_TotalPages_And_Boundaries()
    {
        var page = new PagedResult<int>([1, 2], Page: 2, PageSize: 2, TotalCount: 5);

        page.TotalPages.ShouldBe(3);
        page.HasPrevious.ShouldBeTrue();
        page.HasNext.ShouldBeTrue();
    }

    [Fact]
    public void PagedQuery_Clamps_Page_And_PageSize()
    {
        var query = new TestQuery { Page = -5, PageSize = 5000 };

        query.Page.ShouldBe(1);
        query.PageSize.ShouldBe(20); // clamped to default when out of range
    }

    private sealed record TestQuery : PagedQuery;
}
