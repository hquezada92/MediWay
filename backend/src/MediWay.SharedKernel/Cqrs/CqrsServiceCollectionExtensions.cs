using System.Reflection;
using MediWay.SharedKernel.Validation;
using Microsoft.Extensions.DependencyInjection;

namespace MediWay.SharedKernel.Cqrs;

/// <summary>Registration helpers for the custom CQRS dispatcher, handlers and behaviors.</summary>
public static class CqrsServiceCollectionExtensions
{
    /// <summary>
    /// Registers the <see cref="ISender"/> dispatcher, all <c>IRequestHandler&lt;,&gt;</c> implementations
    /// found in <paramref name="assemblies"/>, and the default validation behavior.
    /// </summary>
    public static IServiceCollection AddMediWayCqrs(this IServiceCollection services, IEnumerable<Assembly> assemblies)
    {
        // Scoped so the dispatcher resolves scoped handlers/behaviors from the current request scope.
        services.AddScoped<ISender, Dispatcher>();

        var assemblyList = assemblies as Assembly[] ?? assemblies.ToArray();

        foreach (var assembly in assemblyList)
        {
            foreach (var type in GetConcreteTypes(assembly))
            {
                foreach (var iface in type.GetInterfaces())
                {
                    if (iface.IsGenericType && iface.GetGenericTypeDefinition() == typeof(IRequestHandler<,>))
                    {
                        services.AddScoped(iface, type);
                    }
                }
            }
        }

        // Telemetry runs outermost so validation failures are also traced, timed, and counted.
        services.AddScoped(typeof(IPipelineBehavior<,>), typeof(TelemetryPipelineBehavior<,>));
        services.AddScoped(typeof(IPipelineBehavior<,>), typeof(ValidationBehavior<,>));

        return services;
    }

    /// <summary>Registers additional pipeline behaviors (called after <see cref="AddMediWayCqrs"/> to control order).</summary>
    public static IServiceCollection AddMediWayPipelineBehavior(this IServiceCollection services, Type behaviorOpenGenericType)
    {
        services.AddScoped(typeof(IPipelineBehavior<,>), behaviorOpenGenericType);
        return services;
    }

    internal static IEnumerable<Type> GetConcreteTypes(Assembly assembly)
    {
        Type[] types;
        try
        {
            types = assembly.GetTypes();
        }
        catch (ReflectionTypeLoadException ex)
        {
            types = ex.Types.Where(t => t is not null).ToArray()!;
        }

        return types.Where(t => t is { IsClass: true, IsAbstract: false, IsGenericTypeDefinition: false });
    }
}
