using MediWay.Modules.Notifications.Application;
using Shouldly;

namespace MediWay.UnitTests.Notifications;

public class TemplateRendererTests
{
    [Fact]
    public void Replaces_All_Placeholders()
    {
        var template = "Hello {patient}, your appointment with {doctor} at {tenant} is on {when}. {reason}";
        var when = new DateTimeOffset(2026, 12, 20, 9, 30, 0, TimeSpan.Zero);

        var rendered = TemplateRenderer.Render(template, "Demo Clinic", "Alice Demo", "Dr. X", when, "checkup");

        rendered.ShouldBe("Hello Alice Demo, your appointment with Dr. X at Demo Clinic is on 2026-12-20 09:30. checkup");
    }

    [Fact]
    public void Missing_Optional_Placeholders_Render_Safely()
    {
        var rendered = TemplateRenderer.Render("When: {when} Reason: {reason}", "T", "P", "D", null, null);

        rendered.ShouldBe("When: n/a Reason: ");
    }
}
