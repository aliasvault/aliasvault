//-----------------------------------------------------------------------
// <copyright file="AuthLoggingService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Auth;

using AliasServerDb;
using AliasServerDb.Models;
using AliasVault.Auth.IpAddress;
using AliasVault.Shared.Models.Configuration;
using AliasVault.Shared.Models.Enums;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

/// <summary>
/// Auth logging service for logging authentication events such as user login attempts.
/// </summary>
/// <param name="serviceProvider">IServiceProvider instance.</param>
/// <param name="httpContextAccessor">IHttpContextAccessor instance.</param>
public class AuthLoggingService(IServiceProvider serviceProvider, IHttpContextAccessor httpContextAccessor)
{
    /// <summary>
    /// Logs a successful auth event.
    /// </summary>
    /// <param name="username">Username of login attempt.</param>
    /// <param name="eventType">The type of auth event.</param>
    /// <param name="userId">The account the event belongs to; looked up by username when null.</param>
    public async Task LogAuthEventSuccessAsync(string username, AuthEventType eventType, string? userId = null)
    {
        using var scope = serviceProvider.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<AliasServerDbContext>();

        var normalizedUsername = username.ToUpperInvariant();
        var user = userId is null
            ? await dbContext.AliasVaultUsers.FirstOrDefaultAsync(u => u.NormalizedUserName == normalizedUsername)
            : await dbContext.AliasVaultUsers.FirstOrDefaultAsync(u => u.Id == userId);

        dbContext.AuthLogs.Add(CreateSuccessLog(httpContextAccessor.HttpContext, username, user?.Id, eventType));

        // Update user's last activity date.
        if (user != null)
        {
            user.LastActivityDate = DateTime.UtcNow;
        }

        await dbContext.SaveChangesAsync();
    }

    /// <summary>
    /// Logs an unsuccessful (failed) authentication attempt.
    /// </summary>
    /// <param name="username">Username of login attempt.</param>
    ///  <param name="eventType">The type of auth event.</param>
    /// <param name="failureReason">Reason of failure. Defaults to AuthFailureReason.None to indicate success.</param>
    public async Task LogAuthEventFailAsync(string username, AuthEventType eventType, AuthFailureReason failureReason)
    {
        using var scope = serviceProvider.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<AliasServerDbContext>();

        var httpContext = httpContextAccessor.HttpContext;
        var clientHeader = httpContext?.Request.Headers["X-AliasVault-Client"].FirstOrDefault();

        var config = httpContext?.RequestServices.GetService<SharedConfig>();
        var ipAddress = IpAddressUtility.GetAnonymizedIpFromContext(httpContext, config?.IpLoggingEnabled == true);

        // Attempts against an existing account belong to that account's log; an unknown username keeps no user id.
        var normalizedUsername = username.ToUpperInvariant();
        var userId = await dbContext.AliasVaultUsers.Where(u => u.NormalizedUserName == normalizedUsername).Select(u => u.Id).FirstOrDefaultAsync();

        var authAttempt = new AuthLog
        {
            Timestamp = DateTime.UtcNow,
            Username = Truncate(username, AuthLog.UsernameMaxLength)!,
            UserId = userId,
            EventType = eventType,
            IsSuccess = false,
            FailureReason = failureReason,
            IpAddress = ipAddress,
            Client = Truncate(clientHeader, AuthLog.ClientMaxLength),
            RequestPath = Truncate(httpContext?.Request.Path.Value, AuthLog.RequestPathMaxLength),
            DeviceType = RequestClientInfo.DetermineDeviceType(httpContext),
            OperatingSystem = RequestClientInfo.DetermineOperatingSystem(httpContext),
            Browser = RequestClientInfo.DetermineBrowser(httpContext),
            Country = RequestClientInfo.DetermineCountry(),
            IsSuspiciousActivity = false,
        };

        dbContext.AuthLogs.Add(authAttempt);
        await dbContext.SaveChangesAsync();
    }

    /// <summary>
    /// Adds a successful auth event to the caller's context, so it is saved together with the change it describes.
    /// </summary>
    /// <param name="context">The database context, saved by the caller.</param>
    /// <param name="user">The user who did it.</param>
    /// <param name="eventType">The type of auth event.</param>
    public void AddAuthEventSuccess(AliasServerDbContext context, AliasVaultUser user, AuthEventType eventType)
    {
        context.AuthLogs.Add(CreateSuccessLog(httpContextAccessor.HttpContext, user.UserName, user.Id, eventType));
    }

    /// <summary>
    /// Adds a successful sharing event to the caller's context, so it is saved together with the change it describes.
    /// </summary>
    /// <param name="context">The database context, saved by the caller.</param>
    /// <param name="user">The user who did it, or whom it concerns when an admin did. Null when a folder has no owner anymore.</param>
    /// <param name="eventType">The event type.</param>
    /// <param name="metadata">What the event is about. For an admin only the username is kept, so it does not look like the user's own action or activity.</param>
    public void AddSharingEvent(AliasServerDbContext context, AliasVaultUser? user, AuthEventType eventType, SharingLogMetadata metadata)
    {
        var log = CreateSuccessLog(metadata.ByAdmin ? null : httpContextAccessor.HttpContext, user?.UserName, metadata.ByAdmin ? null : user?.Id, eventType);
        log.IpAddress = metadata.ByAdmin ? null : log.IpAddress;
        log.Metadata = metadata.ToJson();
        context.AuthLogs.Add(log);
    }

    /// <summary>
    /// Truncates a request-supplied value to its column's maximum length, so an oversized value never breaks the operation being logged.
    /// </summary>
    /// <param name="value">The value to store.</param>
    /// <param name="maxLength">The column's maximum length.</param>
    /// <returns>The value, cut down to the maximum length when longer.</returns>
    private static string? Truncate(string? value, int maxLength) => value is not null && value.Length > maxLength ? value[..maxLength] : value;

    /// <summary>
    /// Creates the log entry of a successful event.
    /// </summary>
    /// <param name="httpContext">The request the event came from, or null when there is none to record.</param>
    /// <param name="username">The username to log.</param>
    /// <param name="userId">The account the event belongs to, or null.</param>
    /// <param name="eventType">The type of auth event.</param>
    /// <returns>The log entry, not yet added to a context.</returns>
    private AuthLog CreateSuccessLog(HttpContext? httpContext, string? username, string? userId, AuthEventType eventType) => new()
    {
        Timestamp = DateTime.UtcNow,
        Username = Truncate(username, AuthLog.UsernameMaxLength) ?? string.Empty,
        UserId = userId,
        EventType = eventType,
        IsSuccess = true,
        IpAddress = IpAddressUtility.GetAnonymizedIpFromContext(httpContext, serviceProvider.GetRequiredService<SharedConfig>().IpLoggingEnabled),
        Client = Truncate(httpContext?.Request.Headers["X-AliasVault-Client"].FirstOrDefault(), AuthLog.ClientMaxLength),
        RequestPath = Truncate(httpContext?.Request.Path.Value, AuthLog.RequestPathMaxLength),
        DeviceType = RequestClientInfo.DetermineDeviceType(httpContext),
        OperatingSystem = RequestClientInfo.DetermineOperatingSystem(httpContext),
        Browser = RequestClientInfo.DetermineBrowser(httpContext),
        Country = RequestClientInfo.DetermineCountry(),
    };
}
