namespace MediWay.Modules.PatientFiles;

/// <summary>
/// PatientFiles module (Phase 3): patient file aggregate + secure document management
/// (pdf/word/png/jpg/jpeg). Documents are encrypted before storage in MinIO; metadata lives in
/// PostgreSQL. Files tie to a Patient and optionally to an Appointment.
/// </summary>
public static class PatientFilesModule
{
    public const string Name = "PatientFiles";
}
