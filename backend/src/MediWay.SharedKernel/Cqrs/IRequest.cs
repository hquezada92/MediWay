namespace MediWay.SharedKernel.Cqrs;

/// <summary>Marker for a request (command or query) that produces a <typeparamref name="TResponse"/>.</summary>
public interface IRequest<out TResponse>;

/// <summary>Handles a single <typeparamref name="TRequest"/>.</summary>
public interface IRequestHandler<in TRequest, TResponse>
    where TRequest : IRequest<TResponse>
{
    Task<TResponse> Handle(TRequest request, CancellationToken cancellationToken);
}

/// <summary>The "next" step in the pipeline (either the next behavior or the handler).</summary>
public delegate Task<TResponse> RequestHandlerDelegate<TResponse>();

/// <summary>Cross-cutting behavior wrapped around a handler (validation, logging, transactions, ...).</summary>
public interface IPipelineBehavior<TRequest, TResponse>
    where TRequest : IRequest<TResponse>
{
    Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken cancellationToken);
}

/// <summary>Entry point to dispatch requests through the behavior pipeline to their handler.</summary>
public interface ISender
{
    /// <summary>
    /// Dispatches a request. <typeparamref name="TResponse"/> is inferred from the request's
    /// <see cref="IRequest{TResponse}"/> implementation, so call sites stay clean:
    /// <c>sender.SendAsync(new SomeCommand(...), ct)</c>.
    /// </summary>
    Task<TResponse> SendAsync<TResponse>(IRequest<TResponse> request, CancellationToken cancellationToken = default);
}
