using System.Text;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Shipping.Tracking;
using DealZone.Domain.Companies;
using DealZone.Infrastructure.Authorization;
using DealZone.Infrastructure.BackgroundJobs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using DealZone.Infrastructure.Shipping;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.IdentityModel.Tokens;

namespace DealZone.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructureServices(
        this IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment? environment = null)
    {
        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentCompanyContext, CurrentCompanyContext>();
        services.AddScoped<ICurrentUser, CurrentUser>();
        services.AddSingleton<IDateTimeProvider, DateTimeProvider>();

        // JWT Settings & Authentication
        services.Configure<JwtSettings>(configuration.GetSection(JwtSettings.SectionName));
        var jwtSettings = configuration.GetSection(JwtSettings.SectionName).Get<JwtSettings>() ?? new JwtSettings();

        // Enforce secret security on startup
        var isDev = environment?.IsDevelopment() ?? true;
        if (!isDev)
        {
            // SHA-256 of the old development key that was committed to the repo (never accept it again).
            const string leakedDevSecretSha256 = "bf86b282ee69873340257b65c9bd112972eb595caeaf8520170c2383a63e06c2";
            if (string.IsNullOrWhiteSpace(jwtSettings.SecretKey) ||
                IsPlaceholderSecret(jwtSettings.SecretKey) ||
                string.Equals(Sha256Hex(jwtSettings.SecretKey), leakedDevSecretSha256, StringComparison.Ordinal) ||
                Encoding.UTF8.GetByteCount(jwtSettings.SecretKey) < 32)
            {
                throw new InvalidOperationException(
                    "In non-development environments, 'JwtSettings:SecretKey' must be set to a custom cryptographically secure secret (at least 32 bytes / 256 bits) and must not use the development default key.");
            }

            if (string.IsNullOrWhiteSpace(jwtSettings.Issuer) || string.IsNullOrWhiteSpace(jwtSettings.Audience))
            {
                throw new InvalidOperationException("'JwtSettings:Issuer' and 'JwtSettings:Audience' must be configured in non-development environments.");
            }
        }
        else if (string.IsNullOrWhiteSpace(jwtSettings.SecretKey) || IsPlaceholderSecret(jwtSettings.SecretKey) || Encoding.UTF8.GetByteCount(jwtSettings.SecretKey) < 16)
        {
            throw new InvalidOperationException(
                "'JwtSettings:SecretKey' is not set. For local development run: dotnet user-secrets set \"JwtSettings:SecretKey\" \"<random 64+ chars>\" --project backend/src/DealZone.Api (see docs/SECURITY_TODO.md).");
        }

        services.AddAuthentication(options =>
        {
            options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
            options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
        })
        .AddJwtBearer(options =>
        {
            options.RequireHttpsMetadata = !isDev;
            options.SaveToken = true;
            options.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidateAudience = true,
                ValidateLifetime = true,
                ValidateIssuerSigningKey = true,
                ValidIssuer = jwtSettings.Issuer,
                ValidAudience = jwtSettings.Audience,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSettings.SecretKey)),
                ClockSkew = TimeSpan.Zero
            };
        });

        // Authorization Handlers (evaluating DB-backed ICurrentCompanyContext)
        services.AddScoped<IAuthorizationHandler, SystemAdminAuthorizationHandler>();
        services.AddScoped<IAuthorizationHandler, CompanyTypeAuthorizationHandler>();
        services.AddScoped<IAuthorizationHandler, VerifiedCompanyAuthorizationHandler>();
        services.AddScoped<IAuthorizationHandler, CompanyRoleAuthorizationHandler>();

        services.AddAuthorization(opts =>
        {
            opts.AddPolicy("SystemAdmin", policy =>
                policy.Requirements.Add(new SystemAdminRequirement()));

            opts.AddPolicy("SystemAdminOnly", policy =>
                policy.Requirements.Add(new SystemAdminRequirement()));

            opts.AddPolicy("BuyerCompany", policy =>
                policy.Requirements.Add(new CompanyTypeRequirement(CompanyType.Buyer)));

            opts.AddPolicy("SupplierCompany", policy =>
                policy.Requirements.Add(new CompanyTypeRequirement(CompanyType.Supplier)));

            opts.AddPolicy("VerifiedCompany", policy =>
                policy.Requirements.Add(new VerifiedCompanyRequirement()));

            opts.AddPolicy("BuyerProcurement", policy =>
            {
                policy.Requirements.Add(new CompanyTypeRequirement(CompanyType.Buyer));
                policy.Requirements.Add(new VerifiedCompanyRequirement());
                policy.Requirements.Add(new CompanyRoleRequirement(CompanyActionRoleMap.BuyerProcurement.ToArray()));
            });

            opts.AddPolicy("SupplierSales", policy =>
            {
                policy.Requirements.Add(new CompanyTypeRequirement(CompanyType.Supplier));
                policy.Requirements.Add(new VerifiedCompanyRequirement());
                policy.Requirements.Add(new CompanyRoleRequirement(CompanyActionRoleMap.SupplierSales.ToArray()));
            });

            // Verification: company Owner/Admin. A user with no company passes, so the service returns the
            // "company.profileRequired" error (409) rather than a 403.
            opts.AddPolicy("VerificationManager", policy =>
                policy.Requirements.Add(new CompanyRoleRequirement(true, CompanyActionRoleMap.Verification.ToArray())));

            opts.AddPolicy("CompanyAdmin", policy =>
            {
                policy.Requirements.Add(new CompanyRoleRequirement(CompanyActionRoleMap.CompanyManagement.ToArray()));
            });
        });

        // File storage
        services.Configure<FileStorageSettings>(configuration.GetSection(FileStorageSettings.SectionName));
        services.AddScoped<IFileStorageService, LocalFileStorageService>();

        // Admin settings
        services.Configure<AdminSettings>(configuration.GetSection(AdminSettings.SectionName));
        services.Configure<PricingSettings>(configuration.GetSection(PricingSettings.SectionName));
        services.Configure<PaymentSettings>(configuration.GetSection(PaymentSettings.SectionName));
        services.Configure<PlatformSettings>(configuration.GetSection(PlatformSettings.SectionName));
        services.Configure<RfqSettings>(configuration.GetSection(RfqSettings.SectionName));
        services.Configure<DirectPurchaseSettings>(configuration.GetSection(DirectPurchaseSettings.SectionName));
        services.Configure<UploadSettings>(configuration.GetSection(UploadSettings.SectionName));
        services.AddSingleton<IUploadValidator, UploadValidator>();
        services.Configure<DisputeSettings>(configuration.GetSection(DisputeSettings.SectionName));
        services.Configure<PurchaseOrderSettings>(configuration.GetSection(PurchaseOrderSettings.SectionName));
        services.Configure<CommissionSettings>(configuration.GetSection(CommissionSettings.SectionName));
        services.Configure<RoutingSettings>(configuration.GetSection(RoutingSettings.SectionName));

        // Feature flags and configurable lists (missing flag = OFF)
        services.AddSingleton<IFeatureFlags, ConfigurationFeatureFlags>();
        services.AddSingleton<IIndustrySectorCatalog, ConfigurationIndustrySectorCatalog>();

        // Governorates as data (cached)
        services.AddMemoryCache();
        services.AddScoped<IGovernorateDirectory, GovernorateDirectory>();
        services.AddScoped<DealZone.Application.Admin.DTOs.IGovernorateStatsService, GovernorateStatsService>();
        services.AddScoped<DealZone.Application.Admin.DTOs.ISectorAdminService, SectorAdminService>();
        services.AddScoped<DealZone.Application.Admin.DTOs.ICommissionSettingsProvider, CommissionSettingsProvider>();
        services.AddScoped<DealZone.Application.Admin.DTOs.ICommissionAdminService, CommissionAdminService>();
        services.AddScoped<DealZone.Application.Admin.DTOs.ICommissionRecorder, CommissionRecorder>();
        services.Configure<AdminReportSettings>(configuration.GetSection(AdminReportSettings.SectionName));
        services.AddScoped<DealZone.Application.Admin.DTOs.IAdminReportsService, AdminReportsService>();
        services.AddScoped<DealZone.Application.Rfqs.DTOs.ISectorSpecTemplateService, SectorSpecTemplateService>();

        // SMTP settings
        services.Configure<SmtpSettings>(configuration.GetSection(SmtpSettings.SectionName));

        // Email Service:
        // Configurable via EmailProvider in appsettings or environment variables ("Smtp" or "Development").
        // If SmtpSettings:Host is provided, SmtpEmailService is activated automatically.
        // Otherwise, DevelopmentEmailService is used in development.
        var isDevelopment = environment?.IsDevelopment() ?? true;
        var emailProvider = configuration["EmailProvider"];
        var hasSmtpHost = !string.IsNullOrWhiteSpace(configuration["SmtpSettings:Host"]);

        if (string.Equals(emailProvider, "Smtp", StringComparison.OrdinalIgnoreCase) ||
            (string.IsNullOrWhiteSpace(emailProvider) && hasSmtpHost))
        {
            services.AddScoped<IEmailService, SmtpEmailService>();
        }
        else if (isDevelopment || string.Equals(emailProvider, "Development", StringComparison.OrdinalIgnoreCase))
        {
            services.AddSingleton<IEmailService, DevelopmentEmailService>();
        }
        else
        {
            services.AddScoped<IEmailService, SmtpEmailService>();
        }

        // Notification e-mails: outbox + sender. Active only when Features:EmailNotifications is ON and there is a
        // transport (SMTP host, or the development file sink). Auth e-mails keep using IEmailService above.
        var useSmtpSender = hasSmtpHost && !string.Equals(emailProvider, "Development", StringComparison.OrdinalIgnoreCase);
        var hasEmailTransport = useSmtpSender || isDevelopment || string.Equals(emailProvider, "Development", StringComparison.OrdinalIgnoreCase);
        var devEmailDirectory = configuration["Email:DevOutputDirectory"];
        if (string.IsNullOrWhiteSpace(devEmailDirectory))
            devEmailDirectory = Path.Combine(environment?.ContentRootPath ?? AppContext.BaseDirectory, "dev-emails");
        services.AddSingleton(sp => new EmailDeliveryGate(sp.GetRequiredService<IFeatureFlags>(), hasEmailTransport));
        if (useSmtpSender)
            services.AddSingleton<IEmailSender, SmtpEmailSender>();
        else
            services.AddSingleton<IEmailSender>(sp => new FileEmailSender(devEmailDirectory!, sp.GetRequiredService<ILogger<FileEmailSender>>()));
        services.AddScoped<IEmailOutboxEnqueuer, EmailOutboxEnqueuer>();
        services.AddScoped<IEmailOutboxProcessor, EmailOutboxProcessor>();
        services.AddHostedService<EmailOutboxBackgroundService>();
        services.AddHostedService<NotificationTemplateBackfillHostedService>();

        // Application Services implemented by Infrastructure
        services.AddScoped<IPasswordHasher, PasswordHasherService>();
        services.AddScoped<IJwtTokenGenerator, JwtTokenGenerator>();
        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<IAvatarReader, AvatarReader>();
        services.AddScoped<ICompanyService, CompanyService>();
        services.AddScoped<IVerificationService, VerificationService>();
        services.AddScoped<IAdminService, AdminService>();
        services.AddScoped<IFieldVerificationService, FieldVerificationService>();
        services.AddScoped<ICatalogService, CatalogService>();
        services.AddScoped<IRfqService, RfqService>();
        services.AddScoped<IRfqSupplierRouter, RfqSupplierRouter>();
        services.AddScoped<IOfferService, OfferService>();
        services.AddScoped<IDealService, DealService>();
        services.AddScoped<IPaymentReceiptService, PaymentReceiptService>();
        services.AddScoped<IDisputeEvidenceService, DisputeEvidenceService>();
        services.AddScoped<IPhotoService, PhotoService>();
        services.AddScoped<IPurchaseOrderService, PurchaseOrderService>();
        services.AddScoped<IShippingService, ShippingService>();
        services.Configure<ShippingSettings>(configuration.GetSection(ShippingSettings.SectionName));
        services.AddSingleton<IShipmentTrackingProvider, ManualProvider>();
        services.AddSingleton<IShipmentTrackingProvider, BostaProvider>();   // stub, flag OFF
        services.AddSingleton<IShipmentTrackingProvider, TrellaProvider>();  // stub, flag OFF
        services.AddSingleton<IShipmentProviderRegistry, ShipmentProviderRegistry>();
        services.AddScoped<IShipmentTrackingService, ShipmentTrackingService>();
        services.AddScoped<IReviewService, ReviewService>();
        services.AddScoped<INotificationService, NotificationService>();
        services.AddScoped<IRfqNumberGenerator, RfqNumberGenerator>();
        services.AddScoped<IPurchasingService, PurchasingService>();
        services.AddScoped<INegotiationService, NegotiationService>();

        // Background Job Infrastructure
        services.Configure<BackgroundJobOptions>(
            configuration.GetSection(BackgroundJobOptions.SectionName));
        services.AddScoped<IOfferExpiryProcessor, OfferExpiryProcessor>();
        services.AddScoped<ITokenCleanupProcessor, TokenCleanupProcessor>();
        services.AddHostedService<OfferExpiryBackgroundService>();
        services.AddHostedService<TokenCleanupBackgroundService>();
        services.AddHostedService<ShipmentTrackingBackgroundService>();

        var connectionString = configuration.GetConnectionString("DefaultConnection");

        services.AddDbContext<DealZoneDbContext>(options =>
        {
            if (!string.IsNullOrWhiteSpace(connectionString))
            {
                options.UseSqlServer(connectionString);
            }
        });

        return services;
    }

    private static bool IsPlaceholderSecret(string? value) =>
        !string.IsNullOrWhiteSpace(value) && value.TrimStart().StartsWith("CHANGE_ME", StringComparison.OrdinalIgnoreCase);

    private static string Sha256Hex(string value) =>
        Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(value))).ToLowerInvariant();
}
