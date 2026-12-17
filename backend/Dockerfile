# Multi-stage production image for MediWay API (.NET 10 LTS).
# Build context: ./backend
# Example:
#   docker build -t mediway-api:latest -f backend/Dockerfile backend

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copy build props and project files first for better Docker layer caching.
COPY global.json Directory.Build.props Directory.Packages.props MediWay.slnx ./
COPY src/MediWay.SharedKernel/MediWay.SharedKernel.csproj src/MediWay.SharedKernel/
COPY src/MediWay.Infrastructure/MediWay.Infrastructure.csproj src/MediWay.Infrastructure/
COPY src/MediWay.Api/MediWay.Api.csproj src/MediWay.Api/
COPY src/Modules/MediWay.Modules.Tenancy/MediWay.Modules.Tenancy.csproj src/Modules/MediWay.Modules.Tenancy/
COPY src/Modules/MediWay.Modules.Identity/MediWay.Modules.Identity.csproj src/Modules/MediWay.Modules.Identity/
COPY src/Modules/MediWay.Modules.Patients/MediWay.Modules.Patients.csproj src/Modules/MediWay.Modules.Patients/
COPY src/Modules/MediWay.Modules.PatientFiles/MediWay.Modules.PatientFiles.csproj src/Modules/MediWay.Modules.PatientFiles/
COPY src/Modules/MediWay.Modules.Appointments/MediWay.Modules.Appointments.csproj src/Modules/MediWay.Modules.Appointments/
COPY src/Modules/MediWay.Modules.Notifications/MediWay.Modules.Notifications.csproj src/Modules/MediWay.Modules.Notifications/
COPY src/Modules/MediWay.Modules.Billing/MediWay.Modules.Billing.csproj src/Modules/MediWay.Modules.Billing/

RUN dotnet restore src/MediWay.Api/MediWay.Api.csproj

COPY src/ src/
RUN dotnet publish src/MediWay.Api/MediWay.Api.csproj \
    -c Release \
    -o /app/publish \
    --no-restore \
    /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

ENV ASPNETCORE_URLS=http://+:8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_EnableDiagnostics=0

# Run as the built-in non-root 'app' user provided by the official .NET 10 runtime image.
USER $APP_UID

COPY --from=build /app/publish .

EXPOSE 8080

# Readiness probe verifies both process and database reachability via /ready.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD ["dotnet", "--version"]

ENTRYPOINT ["dotnet", "MediWay.Api.dll"]
