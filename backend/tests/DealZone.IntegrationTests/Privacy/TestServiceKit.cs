using System.Reflection;
using DealZone.Application.Common.Interfaces;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace DealZone.IntegrationTests.Privacy;

/// <summary>DB-free helpers: EF InMemory context plus tiny fakes, so service rules run without SQL Server.</summary>
internal static class TestServiceKit
{
    public static DealZoneDbContext NewContext() =>
        new(new DbContextOptionsBuilder<DealZoneDbContext>()
            .UseInMemoryDatabase($"dz-{Guid.NewGuid():N}")
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options);

    /// <summary>A do-nothing implementation of any interface (Task results get default values).</summary>
    public static T NoOp<T>() where T : class => DispatchProxy.Create<T, NoOpProxy>();

    public class NoOpProxy : DispatchProxy
    {
        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
        {
            var rt = targetMethod!.ReturnType;
            if (rt == typeof(Task)) return Task.CompletedTask;
            if (rt.IsGenericType && rt.GetGenericTypeDefinition() == typeof(Task<>))
            {
                var inner = rt.GetGenericArguments()[0];
                var value = inner.IsValueType ? Activator.CreateInstance(inner) : null;
                return typeof(Task).GetMethod(nameof(Task.FromResult))!.MakeGenericMethod(inner).Invoke(null, [value]);
            }
            return rt.IsValueType && rt != typeof(void) ? Activator.CreateInstance(rt) : null;
        }
    }
}

internal sealed class FakeCurrentUser : ICurrentUser
{
    public Guid? Id { get; set; }
    public Guid? CompanyId { get; set; }
    public string? Email { get; set; }
    public string? Role { get; set; }
    public bool IsAuthenticated => Id.HasValue;
    public bool IsSystemAdmin { get; set; }
}

internal sealed class FixedClock : IDateTimeProvider
{
    public DateTimeOffset UtcNow { get; set; } = new(2026, 12, 1, 10, 0, 0, TimeSpan.Zero);
}
