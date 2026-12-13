using Microsoft.Extensions.DependencyInjection;

namespace MediWay.SharedKernel.Cqrs;

/// <summary>
/// Default <see cref="ISender"/>: resolves the handler and the ordered behavior pipeline from DI and
/// composes them so the first registered behavior runs outermost. No third-party mediator involved.
/// </summary>
public sealed class Dispatcher : ISender
{
    private readonly IServiceProvider _provider;

    public Dispatcher(IServiceProvider provider) => _provider = provider;

    public Task<TResponse> SendAsync<TRequest, TResponse>(TRequest request, CancellationToken cancellationToken = default)
        where TRequest : IRequest<TResponse>
    {
        ArgumentNullException.ThrowIfNull(request);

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

        return pipeline();
    }
}
