using System.Text.Json;
using DealZone.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;

namespace DealZone.IntegrationTests.Privacy;

/// <summary>P0-7: no JWT key in the repo; startup refuses missing or placeholder keys in every environment.</summary>
public class SecretsConfigurationTests
{
    private sealed class Env(string name) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;
        public string ApplicationName { get; set; } = "DealZone.Api";
        public string ContentRootPath { get; set; } = AppContext.BaseDirectory;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    private static Exception? Start(string environment, string? key)
    {
        var values = new Dictionary<string, string?>
        {
            ["JwtSettings:Issuer"] = "DealZone.Api",
            ["JwtSettings:Audience"] = "DealZone.Clients",
        };
        if (key is not null) values["JwtSettings:SecretKey"] = key;
        var config = new ConfigurationBuilder().AddInMemoryCollection(values).Build();
        var services = new ServiceCollection().AddLogging();
        return Record.Exception(() => services.AddInfrastructureServices(config, new Env(environment)));
    }

    [Theory]
    [InlineData("Development")]
    [InlineData("Production")]
    public void MissingKey_IsRefused(string environment)
    {
        Assert.IsType<InvalidOperationException>(Start(environment, null));
    }

    [Theory]
    [InlineData("Development")]
    [InlineData("Production")]
    public void PlaceholderKey_FromExampleFile_IsRefused(string environment)
    {
        Assert.IsType<InvalidOperationException>(Start(environment, "CHANGE_ME_SET_WITH_DOTNET_USER_SECRETS"));
    }

    [Fact]
    public void DevelopmentError_TellsHowToSetUserSecrets()
    {
        var ex = Start("Development", null);
        Assert.Contains("user-secrets", ex!.Message);
    }

    [Theory]
    [InlineData("Development")]
    [InlineData("Production")]
    public void StrongRandomKey_IsAccepted(string environment)
    {
        Assert.Null(Start(environment, Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(48))));
    }

    private static string ApiFile(string name)
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "DealZone.sln"))) dir = dir.Parent;
        return Path.Combine(dir!.FullName, "src", "DealZone.Api", name);
    }

    [Theory]
    [InlineData("appsettings.json")]
    [InlineData("appsettings.Example.json")]
    [InlineData("appsettings.Production.json")]
    public void CommittedSettings_HaveNoRealJwtKeyOrDbPassword(string file)
    {
        var text = File.ReadAllText(ApiFile(file));
        using var doc = JsonDocument.Parse(text, new JsonDocumentOptions { CommentHandling = JsonCommentHandling.Skip });

        if (doc.RootElement.TryGetProperty("JwtSettings", out var jwt) && jwt.TryGetProperty("SecretKey", out var key))
        {
            var value = key.GetString() ?? string.Empty;
            Assert.True(value.Length == 0 || value.StartsWith("CHANGE_ME", StringComparison.Ordinal), $"{file} has a real-looking JwtSettings:SecretKey");
        }

        Assert.DoesNotMatch(@"(?i)(password|pwd)\s*=\s*(?!CHANGE_ME)[^;""\s]+", text);
    }
}
