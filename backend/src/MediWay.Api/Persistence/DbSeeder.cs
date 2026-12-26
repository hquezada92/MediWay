using MediWay.Infrastructure.Identity;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Appointments.Domain;
using MediWay.Modules.Notifications.Domain;
using MediWay.Modules.Patients.Domain;
using MediWay.Modules.Tenancy.Domain;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Api.Persistence;

/// <summary>
/// Development-only idempotent seed: roles, an application admin, and two demo tenants each with a
/// doctor and a patient (so cross-tenant isolation can be exercised). Never runs outside Development.
/// </summary>
public static class DbSeeder
{
    public const string AdminEmail = "admin@mediway.local";
    public const string TenantAdminEmail = "admin@democlinic.local";
    public const string DoctorEmail = "doctor@democlinic.local";
    public const string AssistantEmail = "assistant@democlinic.local";
    public const string Doctor2Email = "doctor@secondclinic.local";
    private const string SeedPassword = "MediWay#Dev1";

    public static async Task SeedAsync(IServiceProvider services, ILogger logger)
    {
        using var scope = services.CreateScope();
        var roleManager = scope.ServiceProvider.GetRequiredService<RoleManager<ApplicationRole>>();
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var db = scope.ServiceProvider.GetRequiredService<MediWayDbContext>();

        // Seeding writes rows for multiple tenants on the restricted app connection, which RLS
        // would otherwise reject (no ambient tenant). Enable the bypass for this seed session only;
        // the per-connection interceptor resets it on the next logical open.
        await db.Database.OpenConnectionAsync();
        await db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls', 'on', false);");

        try
        {
            foreach (var role in new[]
                     {
                         MediWayRoles.AppAdmin, MediWayRoles.TenantAdmin, MediWayRoles.Doctor, MediWayRoles.Assistant,
                     })
            {
                if (!await roleManager.RoleExistsAsync(role))
                {
                    await roleManager.CreateAsync(new ApplicationRole(role));
                }
            }

            if (await userManager.FindByEmailAsync(AdminEmail) is null)
            {
                var admin = NewUser(AdminEmail, "App Admin", tenantId: null);
                await userManager.CreateAsync(admin, SeedPassword);
                await userManager.AddToRoleAsync(admin, MediWayRoles.AppAdmin);
                logger.LogInformation("Seeded app admin {Email}", AdminEmail);
            }

            await SeedTenantAsync(db, userManager, "demo-clinic", "Demo Clinic",
                TenantAdminEmail, DoctorEmail, AssistantEmail, "Alice Demo", logger);

            await SeedTenantAsync(db, userManager, "second-clinic", "Second Clinic",
                tenantAdminEmail: null, Doctor2Email, assistantEmail: null, "Bob Second", logger);

            await SeedTemplatesAsync(db, logger);
        }
        finally
        {
            await db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls', 'off', false);");
        }
    }

    private static async Task SeedTenantAsync(
        MediWayDbContext db,
        UserManager<ApplicationUser> userManager,
        string slug,
        string name,
        string? tenantAdminEmail,
        string doctorEmail,
        string? assistantEmail,
        string patientName,
        ILogger logger)
    {
        var tenant = await db.Set<Tenant>().FirstOrDefaultAsync(t => t.Slug == slug);
        if (tenant is null)
        {
            tenant = new Tenant
            {
                Id = Guid.NewGuid(),
                Name = name,
                Slug = slug,
                Status = TenantStatus.Active,
                CreatedAt = DateTimeOffset.UtcNow,
            };
            db.Set<Tenant>().Add(tenant);
            await db.SaveChangesAsync();
        }

        if (tenantAdminEmail is not null && await userManager.FindByEmailAsync(tenantAdminEmail) is null)
        {
            var ta = NewUser(tenantAdminEmail, $"{name} Admin", tenant.Id);
            await userManager.CreateAsync(ta, SeedPassword);
            await userManager.AddToRoleAsync(ta, MediWayRoles.TenantAdmin);
        }

        if (await userManager.FindByEmailAsync(doctorEmail) is null)
        {
            var doc = NewUser(doctorEmail, $"{name} Doctor", tenant.Id);
            await userManager.CreateAsync(doc, SeedPassword);
            await userManager.AddToRoleAsync(doc, MediWayRoles.Doctor);
        }

        if (assistantEmail is not null && await userManager.FindByEmailAsync(assistantEmail) is null)
        {
            var asst = NewUser(assistantEmail, $"{name} Assistant", tenant.Id);
            await userManager.CreateAsync(asst, SeedPassword);
            await userManager.AddToRoleAsync(asst, MediWayRoles.Assistant);
        }

        // IgnoreQueryFilters: at seed time there is no ambient tenant, so the EF tenant filter
        // would hide existing rows and break idempotency. RLS bypass is on for this session.
        var tenantId = tenant.Id;
        if (!await db.Set<Patient>().IgnoreQueryFilters().AnyAsync(p => p.TenantId == tenantId))
        {
            var parts = patientName.Split(' ');
            db.Set<Patient>().Add(new Patient
            {
                Id = Guid.NewGuid(),
                TenantId = tenantId,
                FirstName = parts[0],
                LastName = parts.Length > 1 ? parts[1] : parts[0],
                CreatedAt = DateTimeOffset.UtcNow,
            });
            await db.SaveChangesAsync();
        }

        if (!await db.Set<ClinicTest>().IgnoreQueryFilters().AnyAsync(t => t.TenantId == tenantId))
        {
            var defaults = new (string Name, string Category, string? DefaultNotes)[]
            {
                ("Complete Blood Count (CBC)", "Laboratory", "Fasting 8 hours"),
                ("Basic Metabolic Panel (BMP)", "Laboratory", "Fasting 8–12 hours"),
                ("Lipid Panel", "Laboratory", "Fasting 12 hours"),
                ("Hemoglobin A1c (HbA1c)", "Laboratory", null),
                ("Urinalysis", "Laboratory", "Midstream morning sample"),
                ("Electrocardiogram (ECG)", "Cardiology", null),
                ("Chest X-Ray", "Imaging", null),
            };

            foreach (var (testName, category, notes) in defaults)
            {
                db.Set<ClinicTest>().Add(new ClinicTest
                {
                    Id = Guid.NewGuid(),
                    TenantId = tenantId,
                    Name = testName,
                    Category = category,
                    DefaultNotes = notes,
                    IsActive = true,
                    CreatedAt = DateTimeOffset.UtcNow,
                });
            }

            await db.SaveChangesAsync();
        }

        logger.LogInformation("Seeded/verified tenant '{Slug}' with doctor + patient", slug);
    }

    private static async Task SeedTemplatesAsync(MediWayDbContext db, ILogger logger)
    {
        if (await db.Set<NotificationTemplate>().AnyAsync())
        {
            return;
        }

        var defaults = new (NotificationKind Kind, string Subject, string Body)[]
        {
            (NotificationKind.AppointmentScheduled,
                "Appointment scheduled at {tenant}",
                "Hello {patient}, your appointment with {doctor} is scheduled for {when}. {reason}"),
            (NotificationKind.AppointmentComingSoon,
                "Upcoming appointment at {tenant}",
                "Reminder: your appointment with {doctor} is coming up on {when}. {reason}"),
            (NotificationKind.AppointmentCanceled,
                "Appointment canceled at {tenant}",
                "Hello {patient}, your appointment on {when} with {doctor} has been canceled. {reason}"),
            (NotificationKind.AppointmentCompleted,
                "Appointment completed at {tenant}",
                "Hello {patient}, your appointment on {when} with {doctor} was completed. {reason}"),
            (NotificationKind.Prescription,
                "New prescription from {tenant}",
                "Hello {patient}, a new prescription was issued for your appointment on {when}. {reason}"),
            (NotificationKind.Payment,
                "Payment notification from {tenant}",
                "Hello {patient}, a payment is due for your appointment on {when}. {reason}"),
        };

        foreach (var (kind, subject, body) in defaults)
        {
            db.Set<NotificationTemplate>().Add(new NotificationTemplate
            {
                Id = Guid.NewGuid(),
                Kind = kind,
                SubjectTemplate = subject,
                BodyTemplate = body,
                IsActive = true,
            });
        }

        await db.SaveChangesAsync();
        logger.LogInformation("Seeded notification templates");
    }

    private static ApplicationUser NewUser(string email, string displayName, Guid? tenantId) => new()
    {
        Id = Guid.NewGuid(),
        UserName = email,
        Email = email,
        EmailConfirmed = true,
        DisplayName = displayName,
        TenantId = tenantId,
        IsActive = true,
        CreatedAt = DateTimeOffset.UtcNow,
    };
}
