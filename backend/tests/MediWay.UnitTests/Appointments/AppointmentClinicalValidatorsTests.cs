using MediWay.Modules.Appointments.Application;
using Shouldly;

namespace MediWay.UnitTests.Appointments;

public class AppointmentClinicalValidatorsTests
{
    [Fact]
    public void UpdateNotesValidator_Accepts_Null_Empty_And_Valid_Notes()
    {
        var validator = new UpdateAppointmentNotesCommandValidator();
        var id = Guid.NewGuid();

        validator.Validate(new UpdateAppointmentNotesCommand(id, new UpdateAppointmentNotesRequest(null))).IsValid.ShouldBeTrue();
        validator.Validate(new UpdateAppointmentNotesCommand(id, new UpdateAppointmentNotesRequest(""))).IsValid.ShouldBeTrue();
        validator.Validate(new UpdateAppointmentNotesCommand(id, new UpdateAppointmentNotesRequest("Patient improving."))).IsValid.ShouldBeTrue();
    }

    [Fact]
    public void UpdateNotesValidator_Rejects_EmptyId_And_Oversized_Notes()
    {
        var validator = new UpdateAppointmentNotesCommandValidator();

        validator.Validate(new UpdateAppointmentNotesCommand(Guid.Empty, new UpdateAppointmentNotesRequest("ok"))).IsValid.ShouldBeFalse();
        validator.Validate(new UpdateAppointmentNotesCommand(Guid.NewGuid(), new UpdateAppointmentNotesRequest(new string('x', 8001)))).IsValid.ShouldBeFalse();
    }

    [Fact]
    public void AddTestValidator_Validates_Required_Name_And_Limits()
    {
        var validator = new AddAppointmentTestCommandValidator();
        var id = Guid.NewGuid();

        validator.Validate(new AddAppointmentTestCommand(id, new AppointmentTestRequest("Complete Blood Count", "Fasting"))).IsValid.ShouldBeTrue();
        validator.Validate(new AddAppointmentTestCommand(Guid.Empty, new AppointmentTestRequest("CBC", null))).IsValid.ShouldBeFalse();
        validator.Validate(new AddAppointmentTestCommand(id, new AppointmentTestRequest("   ", null))).IsValid.ShouldBeFalse();
        validator.Validate(new AddAppointmentTestCommand(id, new AppointmentTestRequest(new string('a', 201), null))).IsValid.ShouldBeFalse();
        validator.Validate(new AddAppointmentTestCommand(id, new AppointmentTestRequest("CBC", new string('b', 2001)))).IsValid.ShouldBeFalse();
    }

    [Fact]
    public void UpdateTestValidator_Validates_Ids_And_Fields()
    {
        var validator = new UpdateAppointmentTestCommandValidator();
        var apptId = Guid.NewGuid();
        var testId = Guid.NewGuid();

        validator.Validate(new UpdateAppointmentTestCommand(apptId, testId, new UpdateAppointmentTestRequest("Lipid Panel", "Done", true))).IsValid.ShouldBeTrue();
        validator.Validate(new UpdateAppointmentTestCommand(Guid.Empty, testId, new UpdateAppointmentTestRequest("Lipid Panel", null, true))).IsValid.ShouldBeFalse();
        validator.Validate(new UpdateAppointmentTestCommand(apptId, Guid.Empty, new UpdateAppointmentTestRequest("Lipid Panel", null, true))).IsValid.ShouldBeFalse();
        validator.Validate(new UpdateAppointmentTestCommand(apptId, testId, new UpdateAppointmentTestRequest("", null, false))).IsValid.ShouldBeFalse();
    }

    [Fact]
    public void ClinicTestValidators_Enforce_Required_Name_And_Field_Limits()
    {
        var create = new CreateClinicTestCommandValidator();
        create.Validate(new CreateClinicTestCommand(new CreateClinicTestRequest("Thyroid Panel", "Laboratory", "Morning draw"))).IsValid.ShouldBeTrue();
        create.Validate(new CreateClinicTestCommand(new CreateClinicTestRequest("", null, null))).IsValid.ShouldBeFalse();
        create.Validate(new CreateClinicTestCommand(new CreateClinicTestRequest(new string('n', 201), null, null))).IsValid.ShouldBeFalse();
        create.Validate(new CreateClinicTestCommand(new CreateClinicTestRequest("CBC", new string('c', 101), null))).IsValid.ShouldBeFalse();

        var update = new UpdateClinicTestCommandValidator();
        update.Validate(new UpdateClinicTestCommand(Guid.NewGuid(), new UpdateClinicTestRequest("CBC", "Laboratory", null, true))).IsValid.ShouldBeTrue();
        update.Validate(new UpdateClinicTestCommand(Guid.Empty, new UpdateClinicTestRequest("CBC", null, null, true))).IsValid.ShouldBeFalse();
        update.Validate(new UpdateClinicTestCommand(Guid.NewGuid(), new UpdateClinicTestRequest("  ", null, null, false))).IsValid.ShouldBeFalse();
    }
}
