using System.Data.Common;
using DealZone.Infrastructure.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace DealZone.IntegrationTests.Infrastructure;

internal sealed class DisposableSqlServerDatabase : DbConnectionInterceptor
{
    private const string AnchorDatabase = "DealZone_IntegrationAnchor";
    private const string ConnectionVariable = "DEALZONE_TEST_SQL_CONNECTION";
    private const string ServerVariable = "DEALZONE_TEST_SQL_SERVER";
    private const string ApprovalVariable = "DEALZONE_TEST_SQL_APPROVAL";
    private static readonly Lazy<Target> ApprovedTarget = new(ReadTarget);
    private readonly string _connectionString;
    private readonly string _serverName;
    private readonly string _databaseName;
    private readonly Guid _brokerId;

    private DisposableSqlServerDatabase(string connectionString, string serverName, string databaseName, Guid brokerId)
    {
        _connectionString = connectionString;
        _serverName = serverName;
        _databaseName = databaseName;
        _brokerId = brokerId;
    }

    internal static DisposableSqlServerDatabase Create() => ApprovedTarget.Value.CreateDatabase();

    internal DealZoneDbContext CreateContext(bool ignorePendingModelChanges = false)
    {
        var options = new DbContextOptionsBuilder<DealZoneDbContext>();
        Configure(options, ignorePendingModelChanges);
        return new DealZoneDbContext(options.Options);
    }

    internal void Configure(DbContextOptionsBuilder options, bool ignorePendingModelChanges)
    {
        options.UseSqlServer(_connectionString).AddInterceptors(this);
        if (ignorePendingModelChanges)
            options.ConfigureWarnings(w => w.Ignore(RelationalEventId.PendingModelChangesWarning));
    }

    internal void ConfigureHostServices(IServiceCollection services, bool ignorePendingModelChanges = false)
    {
        // Remove the application's options delegates as well as its context registrations.
        services.RemoveAll<IDbContextOptionsConfiguration<DealZoneDbContext>>();
        services.RemoveAll<DbContextOptions<DealZoneDbContext>>();
        services.RemoveAll<DealZoneDbContext>();
        services.AddDbContext<DealZoneDbContext>(options => Configure(options, ignorePendingModelChanges));
    }

    private const string IdentityQuery = """
        SELECT CONVERT(nvarchar(128), SERVERPROPERTY(N'ServerName')), DB_NAME(), service_broker_guid
        FROM sys.databases
        WHERE database_id = DB_ID();
        """;

    public override InterceptionResult ConnectionOpening(
        DbConnection connection, ConnectionEventData eventData, InterceptionResult result)
    {
        if (!string.Equals(connection.Database, _databaseName, StringComparison.OrdinalIgnoreCase))
            throw Unsafe("EF attempted to open a catalog other than the generated test database.");
        return result;
    }

    public override ValueTask<InterceptionResult> ConnectionOpeningAsync(
        DbConnection connection, ConnectionEventData eventData, InterceptionResult result,
        CancellationToken cancellationToken = default) =>
        ValueTask.FromResult(ConnectionOpening(connection, eventData, result));

    public override void ConnectionFailed(DbConnection connection, ConnectionErrorEventData eventData)
    {
        // The SQL Server migrator treats certain SqlExceptions as "database missing" and then creates it.
        // A database made by the guard must already exist. Fail visibly instead of allowing that fallback.
        if (eventData.Exception is SqlException)
            throw Unsafe("The generated test database could not be opened. The tests cannot recreate it.");
    }

    public override Task ConnectionFailedAsync(
        DbConnection connection, ConnectionErrorEventData eventData, CancellationToken cancellationToken = default)
    {
        ConnectionFailed(connection, eventData);
        return Task.CompletedTask;
    }

    public override void ConnectionOpened(DbConnection connection, ConnectionEndEventData eventData)
    {
        try
        {
            using var command = connection.CreateCommand();
            command.CommandText = IdentityQuery;
            using var reader = command.ExecuteReader();
            if (!reader.Read() || !Matches(reader, _serverName, _databaseName, _brokerId))
                throw Unsafe("The opened connection is not the SQL Server database created by this test process.");
        }
        catch (SqlException)
        {
            connection.Close();
            throw Unsafe("The opened test database identity could not be checked.");
        }
        catch
        {
            connection.Close();
            throw;
        }
    }

    public override async Task ConnectionOpenedAsync(
        DbConnection connection, ConnectionEndEventData eventData, CancellationToken cancellationToken = default)
    {
        try
        {
            await using var command = connection.CreateCommand();
            command.CommandText = IdentityQuery;
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            if (!await reader.ReadAsync(cancellationToken) || !Matches(reader, _serverName, _databaseName, _brokerId))
                throw Unsafe("The opened connection is not the SQL Server database created by this test process.");
        }
        catch (SqlException)
        {
            await connection.CloseAsync();
            throw Unsafe("The opened test database identity could not be checked.");
        }
        catch
        {
            await connection.CloseAsync();
            throw;
        }
    }

    private static Target ReadTarget()
    {
        var connection = Environment.GetEnvironmentVariable(ConnectionVariable);
        var server = Environment.GetEnvironmentVariable(ServerVariable)?.Trim();
        if (string.IsNullOrWhiteSpace(connection) || string.IsNullOrWhiteSpace(server) ||
            !Guid.TryParseExact(Environment.GetEnvironmentVariable(ApprovalVariable), "D", out var approval) ||
            approval == Guid.Empty)
            throw Unsafe("Explicit connection, server identity and a nonempty operator approval GUID are required.");

        SqlConnectionStringBuilder builder;
        try
        {
            builder = new SqlConnectionStringBuilder(connection);
        }
        catch (ArgumentException)
        {
            throw Unsafe("The test SQL connection setting is invalid.");
        }

        if (string.IsNullOrWhiteSpace(builder.DataSource) ||
            !string.Equals(builder.InitialCatalog, AnchorDatabase, StringComparison.OrdinalIgnoreCase) ||
            !string.IsNullOrEmpty(builder.AttachDBFilename) || builder.UserInstance ||
            !string.IsNullOrEmpty(builder.FailoverPartner) || builder.ApplicationIntent != ApplicationIntent.ReadWrite)
            throw Unsafe("Use an explicit SQL Server endpoint and the test anchor catalog without attach, user-instance, failover or read-only options.");

        builder.PersistSecurityInfo = false;
        builder.ConnectRetryCount = 0;
        return new Target(builder.ConnectionString, server, approval);
    }

    private static bool Matches(DbDataReader reader, string expectedServer, string expectedDatabase, Guid? expectedBroker = null) =>
        reader.GetValue(0) is string actualServer &&
        reader.GetValue(1) is string actualDatabase &&
        string.Equals(actualServer, expectedServer, StringComparison.OrdinalIgnoreCase) &&
        string.Equals(actualDatabase, expectedDatabase, StringComparison.OrdinalIgnoreCase) &&
        (expectedBroker is null || reader.GetValue(2) is Guid actualBroker && actualBroker == expectedBroker);

    private static InvalidOperationException Unsafe(string reason) => new(
        $"Integration SQL isolation blocked: {reason} Configure {ConnectionVariable}, {ServerVariable} and " +
        $"{ApprovalVariable} for an operator-approved disposable instance; see the DealZone execution ledger.");

    private sealed class Target(string anchorConnectionString, string expectedServer, Guid approval)
    {
        private readonly HashSet<string> _created = new(StringComparer.OrdinalIgnoreCase);
        private readonly object _sync = new();

        internal DisposableSqlServerDatabase CreateDatabase()
        {
            lock (_sync)
            {
                try
                {
                    using var connection = new SqlConnection(anchorConnectionString);
                    connection.Open();
                    VerifyIdentity(connection, AnchorDatabase);

                    using var command = connection.CreateCommand();
                    command.CommandText = """
                        SELECT CONVERT(nvarchar(128), value)
                        FROM sys.extended_properties
                        WHERE class = 0 AND major_id = 0 AND minor_id = 0 AND name = N'DealZoneIntegrationIsolation';
                        """;
                    if (command.ExecuteScalar() is not string marker ||
                        !Guid.TryParseExact(marker, "D", out var actualApproval) || actualApproval != approval)
                        throw Unsafe("The connected test anchor is missing the matching operator approval marker.");

                    // Keep the same session that proved the anchor identity for instance-level checks and creation.
                    connection.ChangeDatabase("master");
                    VerifyIdentity(connection, "master");
                    command.CommandText = """
                        SELECT CASE WHEN IS_SRVROLEMEMBER(N'sysadmin') = 0
                            AND HAS_PERMS_BY_NAME(NULL, NULL, N'ALTER ANY DATABASE') = 0
                            AND HAS_PERMS_BY_NAME(DB_NAME(), N'DATABASE', N'CREATE DATABASE') = 1
                            THEN 1 ELSE 0 END;
                        """;
                    if (command.ExecuteScalar() is not 1)
                        throw Unsafe("Use a restricted test login with CREATE DATABASE in master and without instance-wide database alteration rights.");

                    command.CommandText = "SELECT name FROM sys.databases WHERE database_id > 4;";
                    var anchorVisible = false;
                    using (var databases = command.ExecuteReader())
                    {
                        while (databases.Read())
                        {
                            var name = databases.GetString(0);
                            if (string.Equals(name, AnchorDatabase, StringComparison.OrdinalIgnoreCase))
                                anchorVisible = true;
                            else if (!_created.Contains(name))
                                throw Unsafe("The instance contains a user database not owned by this test process.");
                        }
                    }
                    if (!anchorVisible)
                        throw Unsafe("The test anchor was not visible from master.");

                    // Only generated identifiers reach this statement. CREATE must succeed; never adopt or drop a database on collision.
                    var nameToCreate = $"DealZone_Test_{Guid.NewGuid():N}";
                    command.CommandText = $"CREATE DATABASE [{nameToCreate}];";
                    command.ExecuteNonQuery();

                    connection.ChangeDatabase(nameToCreate);
                    var createdBrokerId = VerifyIdentity(connection, nameToCreate);
                    if (createdBrokerId == Guid.Empty)
                        throw Unsafe("The new database did not report a valid identity.");

                    _created.Add(nameToCreate);
                    var testConnection = new SqlConnectionStringBuilder(anchorConnectionString) { InitialCatalog = nameToCreate };
                    return new DisposableSqlServerDatabase(testConnection.ConnectionString, expectedServer, nameToCreate, createdBrokerId);
                }
                catch (SqlException)
                {
                    throw Unsafe("SQL Server could not verify or create a disposable database. Review the instance and test login setup.");
                }
            }
        }

        private Guid VerifyIdentity(SqlConnection connection, string expectedDatabase)
        {
            using var command = connection.CreateCommand();
            command.CommandText = IdentityQuery;
            using var reader = command.ExecuteReader();
            if (!reader.Read() || !Matches(reader, expectedServer, expectedDatabase))
                throw Unsafe("SQL Server reported a different server or catalog identity than expected.");

            return reader.GetValue(2) is Guid id ? id : Guid.Empty;
        }
    }
}
