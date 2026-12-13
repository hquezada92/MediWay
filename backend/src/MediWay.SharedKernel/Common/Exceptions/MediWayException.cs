namespace MediWay.SharedKernel.Common.Exceptions;

/// <summary>Base for expected, domain-level failures that map to a client error (4xx).</summary>
public abstract class MediWayException : Exception
{
    protected MediWayException(string message) : base(message)
    {
    }

    protected MediWayException(string message, Exception innerException) : base(message, innerException)
    {
    }
}

/// <summary>Thrown when a requested entity does not exist (maps to 404).</summary>
public sealed class NotFoundException : MediWayException
{
    public NotFoundException(string message) : base(message)
    {
    }

    public NotFoundException(string entityName, object key)
        : base($"{entityName} with key '{key}' was not found.")
    {
    }
}

/// <summary>Thrown when a business rule is violated (maps to 400/422).</summary>
public sealed class DomainException : MediWayException
{
    public DomainException(string message) : base(message)
    {
    }
}

/// <summary>Thrown when the caller is not allowed to perform the action (maps to 403).</summary>
public sealed class ForbiddenException : MediWayException
{
    public ForbiddenException(string message) : base(message)
    {
    }
}
