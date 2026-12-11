using DealZone.Api;
using DealZone.Api.Infrastructure;
using DealZone.Api.Options;
using DealZone.Application;
using DealZone.Infrastructure;
using DealZone.Infrastructure.Seeding;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Serilog;

var builder = WebApplication.CreateBuilder(args);

// Configure Serilog
builder.Host.UseSerilog((context, services, configuration) =>
{
    configuration
        .ReadFrom.Configuration(context.Configuration)
        .ReadFrom.Services(services)
        .Enrich.FromLogContext();
});

// Add application layers to DI
builder.Services.AddApplicationServices();
builder.Services.AddInfrastructureServices(builder.Configuration, builder.Environment);
builder.Services.AddApiServices(builder.Configuration, builder.Environment);

var app = builder.Build();

// Every environment: promote AdminSettings:SeedAdminEmail (an already registered user) and ensure the
// reference data (units, the three sectors, spec templates). Idempotent.
// Development only: sample materials/products and demo data (invented values).
if (app.Environment.IsDevelopment())
{
    await AdminUserSeeder.SeedAsync(app.Services);
    await CatalogSeeder.SeedAsync(app.Services, includeSamples: true);
    await DemoDataSeeder.SeedAsync(app.Services);
}
else
{
    // Outside Development a seeding failure (for example the database is not migrated yet) must not stop the
    // site from starting: log it and continue. Run the migration script, then restart to seed.
    try
    {
        await AdminUserSeeder.SeedAsync(app.Services);
        await CatalogSeeder.SeedAsync(app.Services, includeSamples: false);
    }
    catch (Exception ex)
    {
        app.Logger.LogError(ex, "Startup seeding failed. Is the database migrated? The API keeps running.");
    }
}

// Centralized error handling
app.UseExceptionHandler();

// Forwarded headers for reverse proxy compatibility
app.UseForwardedHeaders(new ForwardedHeadersOptions
{
    ForwardedHeaders = Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedFor |
                       Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedProto
});

// Security HTTP headers
app.UseSecurityHeaders();

// Structured HTTP request logging
app.UseSerilogRequestLogging();

if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}

// OpenAPI documentation & Swagger UI (development or explicit configuration opt-in)
var enableSwagger = app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Swagger:Enabled");
if (enableSwagger)
{
    app.MapOpenApi();
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/openapi/v1.json", "DealZone API v1");
        options.RoutePrefix = "swagger";
        options.DocumentTitle = "DealZone Web API";
        options.DisplayRequestDuration();
        options.EnableTryItOutByDefault();
    });
}

app.UseCors(CorsOptions.PolicyName);

app.UseHttpsRedirection();

// Authentication first, so the limiter can tell one signed-in user from another (P2 S-02).
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();

// Health checks
var healthOptions = new HealthCheckOptions
{
    ResponseWriter = HealthCheckResponseWriter.WriteResponse
};

app.MapHealthChecks("/health", healthOptions);
app.MapHealthChecks("/api/v1/health", healthOptions);

app.MapControllers();

try
{
    Log.Information("Starting DealZone Web API host");
    app.Run();
}
catch (Exception ex)
{
    Log.Fatal(ex, "DealZone Web API host terminated unexpectedly");
    throw;
}
finally
{
    Log.CloseAndFlush();
}

public partial class Program;
