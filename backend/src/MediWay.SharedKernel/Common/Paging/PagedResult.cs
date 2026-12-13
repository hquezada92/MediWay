namespace MediWay.SharedKernel.Common.Paging;

/// <summary>A page of results with paging metadata.</summary>
/// <param name="Items">The items in this page.</param>
/// <param name="Page">1-based page index.</param>
/// <param name="PageSize">Requested page size.</param>
/// <param name="TotalCount">Total matching items across all pages.</param>
public sealed record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int TotalCount)
{
    public int TotalPages => PageSize <= 0 ? 0 : (int)Math.Ceiling(TotalCount / (double)PageSize);

    public bool HasPrevious => Page > 1;

    public bool HasNext => Page < TotalPages;
}

/// <summary>Base for paged queries. Modules derive their list queries from this.</summary>
public abstract record PagedQuery
{
    private int _page = 1;
    private int _pageSize = 20;

    public int Page
    {
        get => _page;
        init => _page = value < 1 ? 1 : value;
    }

    public int PageSize
    {
        get => _pageSize;
        init => _pageSize = value is < 1 or > 100 ? 20 : value;
    }
}
