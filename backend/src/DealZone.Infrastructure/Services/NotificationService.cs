using DealZone.Application.Common.Localization;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Models;
using DealZone.Application.Notifications.DTOs;
using DealZone.Domain.Companies;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Notifications;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace DealZone.Infrastructure.Services;

public class NotificationService : INotificationService
{
    private readonly DealZoneDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _dateTimeProvider;
    private readonly ILogger<NotificationService> _logger;
    private readonly IEmailOutboxEnqueuer _emailOutbox;

    public NotificationService(
        DealZoneDbContext context,
        ICurrentUser currentUser,
        IDateTimeProvider dateTimeProvider,
        ILogger<NotificationService> logger,
        IEmailOutboxEnqueuer emailOutbox)
    {
        _context = context;
        _currentUser = currentUser;
        _dateTimeProvider = dateTimeProvider;
        _logger = logger;
        _emailOutbox = emailOutbox;
    }

    public async Task<PagedResult<NotificationResponse>> GetUserNotificationsAsync(
        bool? isRead,
        int pageNumber,
        int pageSize,
        CancellationToken cancellationToken = default)
    {
        var currentUserId = RequireAuthenticatedUserId();

        if (pageNumber < 1) pageNumber = 1;
        if (pageSize < 1) pageSize = 20;
        if (pageSize > 100) pageSize = 100;

        var query = _context.Notifications
            .AsNoTracking()
            .Where(n => n.UserId == currentUserId);

        if (isRead.HasValue)
        {
            query = query.Where(n => n.IsRead == isRead.Value);
        }

        var totalItems = await query.CountAsync(cancellationToken);

        var rows = await query
            .OrderByDescending(n => n.CreatedAtUtc)
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);
        var lang = _currentUser.Language;
        var items = rows.Select(n => ToResponse(n, lang)).ToList();

        return PagedResult<NotificationResponse>.Create(items, pageNumber, pageSize, totalItems);
    }

    public async Task<UnreadCountResponse> GetUnreadCountAsync(
        CancellationToken cancellationToken = default)
    {
        var currentUserId = RequireAuthenticatedUserId();

        var count = await _context.Notifications
            .AsNoTracking()
            .CountAsync(n => n.UserId == currentUserId && !n.IsRead, cancellationToken);

        return new UnreadCountResponse(count);
    }

    public async Task<NotificationResponse> MarkAsReadAsync(
        Guid notificationId,
        CancellationToken cancellationToken = default)
    {
        var currentUserId = RequireAuthenticatedUserId();

        var notification = await _context.Notifications
            .FirstOrDefaultAsync(n => n.Id == notificationId && n.UserId == currentUserId, cancellationToken);

        if (notification is null)
        {
            throw new NotFoundException(nameof(Notification), notificationId);
        }

        notification.MarkAsRead(_dateTimeProvider.UtcNow);
        await _context.SaveChangesAsync(cancellationToken);

        return ToResponse(notification, _currentUser.Language);
    }

    /// <summary>Templated rows render in the reader's language; legacy rows return their stored text.</summary>
    internal static NotificationResponse ToResponse(Notification n, string lang)
    {
        var (title, message) = (n.Title, n.Message);
        if (!string.IsNullOrEmpty(n.TemplateKey))
        {
            var args = string.IsNullOrEmpty(n.TemplateArgsJson)
                ? null
                : System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, string>>(n.TemplateArgsJson);
            title = BackendText.Get(n.TemplateKey + ".title", lang, args);
            message = BackendText.Get(n.TemplateKey + ".message", lang, args);
        }
        return new NotificationResponse(n.Id, n.UserId, n.Type.ToString(), title, message,
            n.RelatedEntityType, n.RelatedEntityId, n.IsRead, n.ReadAtUtc, n.CreatedAtUtc);
    }

    public async Task CreateLocalizedNotificationAsync(
        Guid userId, NotificationType type, LocalizedText template,
        string? relatedEntityType = null, Guid? relatedEntityId = null, string? idempotencyKey = null,
        CancellationToken cancellationToken = default)
    {
        var lang = await _context.Users.Where(u => u.Id == userId).Select(u => u.PreferredLanguage).FirstOrDefaultAsync(cancellationToken);
        var title = BackendText.Get(template.Key + ".title", lang, template.Args);
        var message = BackendText.Get(template.Key + ".message", lang, template.Args);
        await CreateCoreAsync(userId, type, title, message, relatedEntityType, relatedEntityId, idempotencyKey, template, cancellationToken);
    }

    public Task CreateLocalizedNotificationsForCompanyMembersAsync(
        Guid companyId, IEnumerable<CompanyRole>? targetRoles, NotificationType type, LocalizedText template,
        string? relatedEntityType = null, Guid? relatedEntityId = null, string? idempotencyKey = null,
        CancellationToken cancellationToken = default)
        => CreateForMembersCoreAsync(companyId, targetRoles, type,
            BackendText.Get(template.Key + ".title", BackendText.Arabic, template.Args),
            BackendText.Get(template.Key + ".message", BackendText.Arabic, template.Args),
            relatedEntityType, relatedEntityId, idempotencyKey, template, cancellationToken);

    private static void ApplyTemplate(Notification n, LocalizedText? template)
    {
        if (template is null) return;
        n.TemplateKey = template.Key;
        n.TemplateArgsJson = template.Args is null ? null : System.Text.Json.JsonSerializer.Serialize(template.Args);
    }

    public async Task<int> MarkAllAsReadAsync(
        CancellationToken cancellationToken = default)
    {
        var currentUserId = RequireAuthenticatedUserId();
        var now = _dateTimeProvider.UtcNow;

        var unreadNotifications = await _context.Notifications
            .Where(n => n.UserId == currentUserId && !n.IsRead)
            .ToListAsync(cancellationToken);

        if (unreadNotifications.Count == 0)
        {
            return 0;
        }

        foreach (var notification in unreadNotifications)
        {
            notification.MarkAsRead(now);
        }

        await _context.SaveChangesAsync(cancellationToken);
        return unreadNotifications.Count;
    }

    public Task CreateNotificationAsync(
        Guid userId,
        NotificationType type,
        string title,
        string message,
        string? relatedEntityType = null,
        Guid? relatedEntityId = null,
        string? idempotencyKey = null,
        CancellationToken cancellationToken = default)
        => CreateCoreAsync(userId, type, title, message, relatedEntityType, relatedEntityId, idempotencyKey,
            LegacyNotificationMapper.TryMap(title, message), cancellationToken);

    private async Task CreateCoreAsync(
        Guid userId,
        NotificationType type,
        string title,
        string message,
        string? relatedEntityType,
        Guid? relatedEntityId,
        string? idempotencyKey,
        LocalizedText? template,
        CancellationToken cancellationToken)
    {
        if (userId == Guid.Empty) return;

        if (!string.IsNullOrWhiteSpace(idempotencyKey))
        {
            var exists = await _context.Notifications
                .AnyAsync(n => n.UserId == userId && n.IdempotencyKey == idempotencyKey, cancellationToken);

            if (exists)
            {
                _logger.LogInformation(
                    "Notification for user {UserId} with idempotency key '{Key}' already exists. Skipping duplicate.",
                    userId, idempotencyKey);
                return;
            }
        }

        var notification = Notification.Create(
            userId,
            type,
            title,
            message,
            relatedEntityType,
            relatedEntityId,
            idempotencyKey,
            _dateTimeProvider.UtcNow);
        ApplyTemplate(notification, template);

        _context.Notifications.Add(notification);

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex)
        {
            _context.Entry(notification).State = EntityState.Detached;

            var isUniqueViolation = !string.IsNullOrWhiteSpace(idempotencyKey) &&
                (ex.InnerException is Microsoft.Data.SqlClient.SqlException sqlEx && (sqlEx.Number == 2601 || sqlEx.Number == 2627));

            if (isUniqueViolation)
            {
                _logger.LogInformation(
                    "Idempotency conflict for user {UserId} and key '{Key}'. Duplicate suppressed.",
                    userId, idempotencyKey);
                return;
            }

            _logger.LogError(ex, "DbUpdateException saving notification for user {UserId}", userId);
            throw;
        }

        await SafeEnqueueEmailAsync([notification], cancellationToken);
    }

    public Task CreateNotificationsForCompanyMembersAsync(
        Guid companyId,
        IEnumerable<CompanyRole>? targetRoles,
        NotificationType type,
        string title,
        string message,
        string? relatedEntityType = null,
        Guid? relatedEntityId = null,
        string? idempotencyKey = null,
        CancellationToken cancellationToken = default)
        => CreateForMembersCoreAsync(companyId, targetRoles, type, title, message, relatedEntityType, relatedEntityId, idempotencyKey,
            LegacyNotificationMapper.TryMap(title, message), cancellationToken);

    private async Task CreateForMembersCoreAsync(
        Guid companyId,
        IEnumerable<CompanyRole>? targetRoles,
        NotificationType type,
        string title,
        string message,
        string? relatedEntityType,
        Guid? relatedEntityId,
        string? idempotencyKey,
        LocalizedText? template,
        CancellationToken cancellationToken)
    {
        if (companyId == Guid.Empty) return;

        var query = _context.CompanyMembers
            .AsNoTracking()
            .Where(m => m.CompanyId == companyId && m.IsActive);

        if (targetRoles is not null && targetRoles.Any())
        {
            query = query.Where(m => targetRoles.Contains(m.Role));
        }

        var userIds = await query
            .Select(m => m.UserId)
            .Distinct()
            .ToListAsync(cancellationToken);

        if (userIds.Count == 0)
        {
            return;
        }

        var now = _dateTimeProvider.UtcNow;
        var toAdd = new List<Notification>();

        foreach (var userId in userIds)
        {
            var userKey = string.IsNullOrWhiteSpace(idempotencyKey) ? null : $"{idempotencyKey}_{userId}";

            if (!string.IsNullOrWhiteSpace(userKey))
            {
                var exists = await _context.Notifications
                    .AnyAsync(n => n.UserId == userId && n.IdempotencyKey == userKey, cancellationToken);
                if (exists) continue;
            }

            var item = Notification.Create(
                userId,
                type,
                title,
                message,
                relatedEntityType,
                relatedEntityId,
                userKey,
                now);
            ApplyTemplate(item, template);
            toAdd.Add(item);
        }

        if (toAdd.Count > 0)
        {
            _context.Notifications.AddRange(toAdd);
            try
            {
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateException ex)
            {
                foreach (var item in toAdd)
                {
                    _context.Entry(item).State = EntityState.Detached;
                }

                var isUniqueViolation = ex.InnerException is Microsoft.Data.SqlClient.SqlException sqlEx &&
                    (sqlEx.Number == 2601 || sqlEx.Number == 2627);

                if (isUniqueViolation)
                {
                    _logger.LogWarning(ex, "DbUpdateException saving notifications for company {CompanyId}. Duplicate key suppressed.", companyId);
                    return;
                }

                _logger.LogError(ex, "DbUpdateException saving notifications for company {CompanyId}", companyId);
                throw;
            }

            await SafeEnqueueEmailAsync(toAdd, cancellationToken);
        }
    }

    /// <summary>E-mail is a side effect: whatever happens here must never fail the operation that created the notification.</summary>
    private async Task SafeEnqueueEmailAsync(IReadOnlyCollection<Notification> notifications, CancellationToken cancellationToken)
    {
        try
        {
            await _emailOutbox.EnqueueAsync(notifications, cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(ex, "Queuing notification e-mails failed; the in-site notifications were created.");
        }
    }

    private Guid RequireAuthenticatedUserId()
    {
        if (_currentUser?.Id is null || _currentUser.Id == Guid.Empty)
        {
            throw new UnauthorizedException("User must be authenticated.");
        }

        return _currentUser.Id.Value;
    }
}
