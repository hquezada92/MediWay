using MediWay.Modules.Appointments.Domain;
using Shouldly;

namespace MediWay.UnitTests.Appointments;

public class AppointmentStateGuardTests
{
    private static Appointment WithStatus(AppointmentStatus status) => new() { Status = status };

    [Fact]
    public void Scheduled_Allows_Reschedule_Cancel_Complete_NoShow()
    {
        var a = WithStatus(AppointmentStatus.Scheduled);

        AppointmentStateGuard.CanReschedule(a).ShouldBeTrue();
        AppointmentStateGuard.CanCancel(a).ShouldBeTrue();
        AppointmentStateGuard.CanComplete(a).ShouldBeTrue();
        AppointmentStateGuard.CanMarkNoShow(a).ShouldBeTrue();
    }

    [Theory]
    [InlineData(AppointmentStatus.Completed)]
    [InlineData(AppointmentStatus.Canceled)]
    [InlineData(AppointmentStatus.NoShow)]
    public void Terminal_Statuses_Block_All_Transitions(AppointmentStatus status)
    {
        var a = WithStatus(status);

        AppointmentStateGuard.CanReschedule(a).ShouldBeFalse();
        AppointmentStateGuard.CanCancel(a).ShouldBeFalse();
        AppointmentStateGuard.CanComplete(a).ShouldBeFalse();
        AppointmentStateGuard.CanMarkNoShow(a).ShouldBeFalse();
    }
}
