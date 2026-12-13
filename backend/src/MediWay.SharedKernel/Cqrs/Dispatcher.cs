using System.Reflection;
using Microsoft.Extensions.DependencyInjection;

namespace MediWay.SharedKernel.Cqrs;

/// <summary>
/// Default <see cref="ISender"/>: resolves the handler and the ordered behavior pipeline from DI and
/// composes them so the first registered behavior runs outermost. No third-party mediator involved.
/// </summary>
public sealed class Dispatcher : ISender
{
    private static readonly MethodInfo SendCoreMethod =
        typeof(Dispatcher).GetMethod(nameof(SendCore), BindingFlags.NonPublic | BindingFlags.Instance)!;

    private readonly IServiceProvider _provider;

    public Dispatcher(IServiceProvider provider) => _provider = provider;

    public Task<TResponse> SendAsync<TResponse>(IRequest<TResponse> request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        // Close the typed core over the concrete request type so handlers/behaviors resolve strongly typed.
        var core = SendCoreMethod.MakeGenericMethod(request.GetType(), typeof(TResponse));
        return (Task<TResponse>)core.Invoke(this, [request, cancellationToken])!;
    }

    private async Task<TResponse> SendCore<TRequest, TResponse>(TRequest request, CancellationToken cancellationToken)
        where TRequest : IRequest<TResponse>
    {
        var handler = _provider.GetRequiredService<IRequestHandler<TRequest, TResponse>>();
        var behaviors = _provider.GetServices<IPipelineBehavior<TRequest, TResponse>>().ToArray();

        RequestHandlerDelegate<TResponse> pipeline = () => handler.Handle(request, cancellationToken);

        // Wrap from the last behavior to the first so behaviors[0] is outermost.
        for (var i = behaviors.Length - 1; i >= 0; i--)
        {
            var behavior = behaviors[i];
            var next = pipeline;
            pipeline = () => behavior.Handle(request, next, cancellationToken);
        }

        return await pipeline();
    }
}
