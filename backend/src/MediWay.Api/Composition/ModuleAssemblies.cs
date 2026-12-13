using System.Reflection;
using MediWay.Modules.Appointments;
using MediWay.Modules.Billing;
using MediWay.Modules.Identity.Domain;
using MediWay.Modules.Notifications;
using MediWay.Modules.PatientFiles;
using MediWay.Modules.Patients.Domain;
using MediWay.Modules.Tenancy.Domain;
using MediWay.SharedKernel.Common;

namespace MediWay.Api.Composition;

/// <summary>
/// Enumerates the module assemblies so the composition root can scan them for EF configurations,
/// CQRS handlers and FluentValidation validators. Add new modules here.
/// </summary>
public sealed class ModuleAssemblies : IModuleAssemblies
{
    public IReadOnlyList<Assembly> Assemblies { get; } =
    [
        typeof(Tenant).Assembly,
        typeof(ApplicationUser).Assembly,
        typeof(Patient).Assembly,
        typeof(PatientFilesModule).Assembly,
        typeof(AppointmentsModule).Assembly,
        typeof(NotificationsModule).Assembly,
        typeof(BillingModule).Assembly,
    ];
}
