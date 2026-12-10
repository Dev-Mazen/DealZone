using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using DealZone.Application.Auth.DTOs;
using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Identity;
using DealZone.IntegrationTests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using SkiaSharp;

namespace DealZone.IntegrationTests.Endpoints;

public class ProfileAvatarIntegrationTests
{
    [Fact]
    public async Task AvatarLifecycle_ValidatesContentAndOwnershipAndRollsBackFailedWrite()
    {
        var database = DisposableSqlServerDatabase.Create();
        await using var db = database.CreateContext();
        var owner = new User { Email = "owner@example.test", FullName = "Avatar Owner" };
        var other = new User { Email = "other@example.test", FullName = "Other User" };
        await db.Database.MigrateAsync();
        db.Users.AddRange(owner, other);
        await db.SaveChangesAsync();

        await using var factory = new AvatarTestFactory(database);
        using var client = factory.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
        using var publicClient = factory.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
        using var scope = factory.Services.CreateScope();
        var tokens = scope.ServiceProvider.GetRequiredService<IJwtTokenGenerator>();

        Assert.Contains("/api/v1/auth/profile/avatar", await publicClient.GetStringAsync("/openapi/v1.json"));
        Assert.Equal(HttpStatusCode.Unauthorized, (await Save(publicClient, Png())).StatusCode);
        client.DefaultRequestHeaders.Authorization = new("Bearer", tokens.GenerateAccessToken(owner, null, null));
        Assert.Null((await client.GetFromJsonAsync<UserProfileResponse>("/api/v1/auth/me"))!.AvatarUrl);
        Assert.Equal(HttpStatusCode.BadRequest, (await Save(client, [1, 2, 3])).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Save(client, new byte[5 * 1024 * 1024 + 1])).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await client.PutAsync($"/api/v1/auth/profile/avatar/{other.Id}", new StringContent(""))).StatusCode);

        var first = await Profile(await Save(client, Png(), other.Id));
        Assert.Equal(owner.Id, first.Id);
        Assert.NotNull(first.AvatarUrl);
        Assert.Null(await db.Users.Where(u => u.Id == other.Id).Select(u => u.AvatarKey).SingleAsync());
        using var image = await publicClient.GetAsync(first.AvatarUrl);
        Assert.Equal("image/webp", image.Content.Headers.ContentType?.MediaType);
        Assert.True(image.Headers.CacheControl?.NoStore);

        var replacement = await Profile(await Save(client, Png()));
        Assert.NotEqual(first.AvatarUrl, replacement.AvatarUrl);
        Assert.Equal(HttpStatusCode.NotFound, (await publicClient.GetAsync(first.AvatarUrl)).StatusCode);
        Assert.Equal(1, await db.UserAvatars.CountAsync());

        await db.Database.ExecuteSqlRawAsync("ALTER TABLE UserAvatars WITH NOCHECK ADD CONSTRAINT CK_TestAvatarWriteFailure CHECK (DATALENGTH(Image) = 1)");
        Assert.Equal(HttpStatusCode.InternalServerError, (await Save(client, Png(SKColors.Red))).StatusCode);
        Assert.Equal(replacement.AvatarUrl, (await client.GetFromJsonAsync<UserProfileResponse>("/api/v1/auth/me"))!.AvatarUrl);
        Assert.Equal(HttpStatusCode.OK, (await publicClient.GetAsync(replacement.AvatarUrl)).StatusCode);
        await db.Database.ExecuteSqlRawAsync("ALTER TABLE UserAvatars DROP CONSTRAINT CK_TestAvatarWriteFailure");

        var removed = await Profile(await Save(client, null, remove: true));
        Assert.Null(removed.AvatarUrl);
        Assert.Equal("Updated Avatar Owner", removed.FullName);
        Assert.Equal(owner.Id, removed.Id);
        Assert.Equal(HttpStatusCode.NotFound, (await publicClient.GetAsync(replacement.AvatarUrl)).StatusCode);
        Assert.Empty(await db.UserAvatars.ToListAsync());
    }

    private sealed class AvatarTestFactory(DisposableSqlServerDatabase database) : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.ConfigureTestServices(services => database.ConfigureHostServices(services));
        }

        protected override IHost CreateHost(IHostBuilder builder)
        {
            builder.ConfigureHostConfiguration(config => config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["JwtSettings:SecretKey"] = Guid.NewGuid().ToString("N") + Guid.NewGuid().ToString("N"),
                ["JwtSettings:Issuer"] = "DealZoneAvatarTests",
                ["JwtSettings:Audience"] = "DealZoneAvatarTests",
                ["Swagger:Enabled"] = "true",
                ["CorsSettings:AllowedOrigins:0"] = "https://localhost",
                ["RateLimiting:Enabled"] = "false"
            }));
            return base.CreateHost(builder);
        }
    }

    private static byte[] Png(SKColor? color = null)
    {
        using var bitmap = new SKBitmap(10, 10);
        bitmap.Erase(color ?? SKColors.Blue);
        using var image = bitmap.Encode(SKEncodedImageFormat.Png, 100);
        return image.ToArray();
    }

    [Theory]
    [InlineData(SKEncodedImageFormat.Jpeg)]
    [InlineData(SKEncodedImageFormat.Png)]
    [InlineData(SKEncodedImageFormat.Webp)]
    public async Task DecoderAcceptsSupportedFormatsAndBoundsOutput(SKEncodedImageFormat format)
    {
        using var bitmap = new SKBitmap(640, 480);
        bitmap.Erase(SKColors.Blue);
        using var encoded = bitmap.Encode(format, 90);
        using var source = new MemoryStream(encoded.ToArray());
        var normalized = await DealZone.Infrastructure.Services.AvatarImage.NormalizeAsync(source, 5 * 1024 * 1024, default);
        using var codec = SKCodec.Create(new MemoryStream(normalized));
        Assert.Equal(SKEncodedImageFormat.Webp, codec.EncodedFormat);
        Assert.Equal(384, codec.Info.Width);
        Assert.Equal(288, codec.Info.Height);
    }

    private static async Task<HttpResponseMessage> Save(HttpClient client, byte[]? bytes, Guid? other = null, bool remove = false)
    {
        using var body = new MultipartFormDataContent();
        body.Add(new StringContent("Updated Avatar Owner"), "fullName");
        body.Add(new StringContent(remove.ToString()), "removeAvatar");
        if (other.HasValue) body.Add(new StringContent(other.ToString()!), "userId");
        if (bytes != null)
        {
            var file = new ByteArrayContent(bytes);
            file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            body.Add(file, "avatar", "avatar.png");
        }
        return await client.PutAsync("/api/v1/auth/profile/avatar", body);
    }

    private static async Task<UserProfileResponse> Profile(HttpResponseMessage response)
    {
        using (response)
        {
            Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
            return (await response.Content.ReadFromJsonAsync<UserProfileResponse>())!;
        }
    }
}
