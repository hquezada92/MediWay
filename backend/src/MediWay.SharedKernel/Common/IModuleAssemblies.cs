using System.Reflection;

namespace MediWay.SharedKernel.Common;

/// <summary>
/// Provides the set of module assemblies the composition root wants scanned for EF configurations
/// and CQRS handlers. Implemented in the API host (which references every module).
/// </summary>
public interface IModuleAssemblies
{
    IReadOnlyList<Assembly> Assemblies { get; }
}
