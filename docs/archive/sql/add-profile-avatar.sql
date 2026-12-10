-- WARNING: DO NOT RUN. Old script, archived. EF Core migrations (Infrastructure/Persistence/Migrations) are the only reference.
BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261119191747_AddOptionalProfileAvatar'
)
BEGIN
    ALTER TABLE [Users] ADD [AvatarKey] uniqueidentifier NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261119191747_AddOptionalProfileAvatar'
)
BEGIN
    CREATE TABLE [UserAvatars] (
        [UserId] uniqueidentifier NOT NULL,
        [Image] varbinary(max) NOT NULL,
        CONSTRAINT [PK_UserAvatars] PRIMARY KEY ([UserId]),
        CONSTRAINT [FK_UserAvatars_Users_UserId] FOREIGN KEY ([UserId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261119191747_AddOptionalProfileAvatar'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [IX_Users_AvatarKey] ON [Users] ([AvatarKey]) WHERE [AvatarKey] IS NOT NULL');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261119191747_AddOptionalProfileAvatar'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261119191747_AddOptionalProfileAvatar', N'10.0.3');
END;

COMMIT;
GO
