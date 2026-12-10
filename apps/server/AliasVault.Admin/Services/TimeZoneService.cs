//-----------------------------------------------------------------------
// <copyright file="TimeZoneService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Admin.Services;

using System.Globalization;
using System.Text.RegularExpressions;
using AliasVault.Shared.Server.Services;

/// <summary>
/// Shows dates and times in the admin's time zone: the one picked in the account settings, or else the browser's own.
/// </summary>
/// <param name="httpContextAccessor">IHttpContextAccessor instance.</param>
/// <param name="serverSettingsService">ServerSettingsService instance.</param>
public sealed partial class TimeZoneService(IHttpContextAccessor httpContextAccessor, ServerSettingsService serverSettingsService)
{
    /// <summary>
    /// The cookie holding the browser's time zone, written by utilities.js on every page load.
    /// </summary>
    private const string BrowserTimeZoneCookie = "AliasVault.Admin.BrowserTimeZone";

    /// <summary>
    /// The server setting holding the time zone picked by the admin, absent or empty for automatic.
    /// </summary>
    private const string TimeZoneSettingKey = "AdminTimeZone";

    /// <summary>
    /// Time zones to pick from besides UTC (curated list on purpose for readability).
    /// </summary>
    private static readonly string[] TimeZoneCities =
    [
        "Pacific/Honolulu", "America/Anchorage", "America/Los_Angeles", "America/Denver", "America/Phoenix", "America/Chicago", "America/Mexico_City",
        "America/New_York", "America/Toronto", "America/Bogota", "America/Santiago", "America/Sao_Paulo", "America/Argentina/Buenos_Aires",
        "Europe/London", "Europe/Dublin", "Europe/Lisbon", "Africa/Lagos", "Europe/Amsterdam", "Europe/Berlin", "Europe/Madrid", "Europe/Paris",
        "Europe/Rome", "Europe/Stockholm", "Europe/Athens", "Europe/Helsinki", "Europe/Kyiv", "Africa/Cairo", "Africa/Johannesburg", "Europe/Istanbul",
        "Europe/Moscow", "Asia/Riyadh", "Asia/Dubai", "Asia/Tehran", "Asia/Karachi", "Asia/Kolkata", "Asia/Bangkok", "Asia/Singapore", "Asia/Shanghai",
        "Asia/Tokyo", "Asia/Seoul", "Australia/Sydney", "Pacific/Auckland",
    ];

    private string? _preference;
    private string? _browserTimeZoneId;
    private TimeZoneInfo _timeZone = TimeZoneInfo.Utc;

    /// <summary>
    /// Gets the IANA id of the time zone dates are shown in.
    /// </summary>
    public string TimeZoneId { get; private set; } = "UTC";

    /// <summary>
    /// Gets the IANA id of the browser's time zone, or UTC when the browser has not told it yet.
    /// </summary>
    public string BrowserTimeZoneId => _browserTimeZoneId ??= ReadBrowserTimeZoneId();

    /// <summary>
    /// Gets the time zones to pick from: UTC, then the cities by their current UTC offset and name. A stored time zone outside the list is added.
    /// </summary>
    /// <param name="stored">The stored time zone, empty for automatic.</param>
    /// <returns>The time zones with their labels, such as "(UTC+1) Amsterdam".</returns>
    public static IReadOnlyList<TimeZoneOption> GetTimeZoneOptions(string? stored)
    {
        var utcNow = DateTime.UtcNow;
        string[] ids = !string.IsNullOrEmpty(stored) && stored != "UTC" && !TimeZoneCities.Contains(stored) ? [.. TimeZoneCities, stored] : TimeZoneCities;
        var cities = ids
            .Select(id => (Id: id, City: id[(id.LastIndexOf('/') + 1)..].Replace('_', ' '), Offset: FindTimeZone(id)?.GetUtcOffset(utcNow)))
            .Where(zone => zone.Offset is not null || zone.Id == stored)
            .OrderBy(zone => zone.Offset ?? TimeSpan.MaxValue)
            .ThenBy(zone => zone.City, StringComparer.Ordinal)
            .Select(zone => new TimeZoneOption(zone.Id, zone.Offset is null ? zone.Id : $"({FormatUtcOffset(zone.Offset.Value)}) {zone.City}"));
        return [new TimeZoneOption("UTC", "UTC"), .. cities];
    }

    /// <summary>
    /// Whether a value is a time zone id that can be stored as the admin's preference.
    /// </summary>
    /// <param name="timeZoneId">The time zone id.</param>
    /// <returns>True when the runtime knows the time zone.</returns>
    public static bool IsValidTimeZone(string? timeZoneId) => FindTimeZone(timeZoneId) is not null;

    /// <summary>
    /// Gets the time zone picked by the admin, empty for automatic.
    /// </summary>
    /// <returns>The stored time zone id, or empty.</returns>
    public async Task<string> GetPreferenceAsync() => await serverSettingsService.GetSettingAsync(TimeZoneSettingKey) ?? string.Empty;

    /// <summary>
    /// Loads the time zone picked by the admin and shows dates in it.
    /// </summary>
    /// <returns>A task.</returns>
    public async Task LoadPreferenceAsync() => UsePreference(await GetPreferenceAsync());

    /// <summary>
    /// Stores the time zone picked by the admin and shows dates in it.
    /// </summary>
    /// <param name="preference">The time zone id, empty for automatic.</param>
    /// <returns>A task.</returns>
    public async Task SavePreferenceAsync(string preference)
    {
        await serverSettingsService.SetSettingAsync(TimeZoneSettingKey, preference == string.Empty ? null : preference);
        UsePreference(preference);
    }

    /// <summary>
    /// Converts a stored moment to the admin's time zone.
    /// </summary>
    /// <param name="value">The stored moment.</param>
    /// <returns>The moment in the admin's time zone.</returns>
    public DateTime ToLocal(DateTime value) => TimeZoneInfo.ConvertTimeFromUtc(ToUtc(value), _timeZone);

    /// <summary>
    /// Gets the current date and time in the admin's time zone.
    /// </summary>
    /// <returns>The current moment in the admin's time zone.</returns>
    public DateTime Now() => ToLocal(DateTime.UtcNow);

    /// <summary>
    /// Formats the date and time of a stored moment in the admin's time zone.
    /// </summary>
    /// <param name="value">The stored moment.</param>
    /// <returns>The date and time, such as 2026-12-31 14:05.</returns>
    public string FormatDateTime(DateTime value) => ToLocal(value).ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture);

    /// <summary>
    /// Formats the date and time of a stored moment in the admin's time zone, or the fallback when there is none.
    /// </summary>
    /// <param name="value">The stored moment.</param>
    /// <param name="fallback">The text shown without a moment.</param>
    /// <returns>The date and time, or the fallback.</returns>
    public string FormatDateTime(DateTime? value, string fallback) => value is null ? fallback : FormatDateTime(value.Value);

    /// <summary>
    /// Formats the date of a stored moment in the admin's time zone.
    /// </summary>
    /// <param name="value">The stored moment.</param>
    /// <returns>The date, such as 2026-12-31.</returns>
    public string FormatDate(DateTime value) => ToLocal(value).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    /// <summary>
    /// Formats the time of a stored moment in the admin's time zone.
    /// </summary>
    /// <param name="value">The stored moment.</param>
    /// <returns>The time, such as 14:05.</returns>
    public string FormatTime(DateTime value) => ToLocal(value).ToString("HH:mm", CultureInfo.InvariantCulture);

    /// <summary>
    /// Converts a stored moment to UTC: values without a kind are stored as UTC.
    /// </summary>
    private static DateTime ToUtc(DateTime value) => value.Kind == DateTimeKind.Local ? value.ToUniversalTime() : DateTime.SpecifyKind(value, DateTimeKind.Utc);

    /// <summary>
    /// Writes a UTC offset as UTC+1, UTC+5:30 or UTC-3, and just UTC when it is zero.
    /// </summary>
    private static string FormatUtcOffset(TimeSpan offset)
    {
        if (offset == TimeSpan.Zero)
        {
            return "UTC";
        }

        var minutes = offset.Duration().Minutes;
        return $"UTC{(offset < TimeSpan.Zero ? '-' : '+')}{offset.Duration().Hours}{(minutes > 0 ? $":{minutes:D2}" : string.Empty)}";
    }

    /// <summary>
    /// Finds a time zone by its IANA id, or null when the id is malformed or unknown to the runtime.
    /// </summary>
    private static TimeZoneInfo? FindTimeZone(string? timeZoneId)
    {
        if (string.IsNullOrEmpty(timeZoneId) || timeZoneId.Length > 64 || !TimeZoneIdPattern().IsMatch(timeZoneId))
        {
            return null;
        }

        return TimeZoneInfo.TryFindSystemTimeZoneById(timeZoneId, out var zone) ? zone : null;
    }

    /// <summary>
    /// The shape of an IANA time zone id, such as UTC or America/Argentina/Buenos_Aires.
    /// </summary>
    [GeneratedRegex("^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+){0,2}$")]
    private static partial Regex TimeZoneIdPattern();

    /// <summary>
    /// Reads the browser's time zone from its cookie, falling back to UTC.
    /// </summary>
    private string ReadBrowserTimeZoneId()
    {
        var cookie = httpContextAccessor.HttpContext?.Request.Cookies[BrowserTimeZoneCookie];
        return IsValidTimeZone(cookie) ? cookie! : "UTC";
    }

    /// <summary>
    /// Shows dates in the time zone the admin picked, or in the browser's own when it is empty or unknown.
    /// </summary>
    private void UsePreference(string preference)
    {
        if (preference == _preference)
        {
            return;
        }

        _preference = preference;
        var zone = FindTimeZone(preference);
        TimeZoneId = zone is null ? BrowserTimeZoneId : preference;
        _timeZone = zone ?? FindTimeZone(TimeZoneId) ?? TimeZoneInfo.Utc;
    }

    /// <summary>
    /// A time zone to pick: its IANA id and its label.
    /// </summary>
    /// <param name="Id">The IANA id, such as Europe/Amsterdam.</param>
    /// <param name="Label">The label, such as "(UTC+1) Amsterdam".</param>
    public sealed record TimeZoneOption(string Id, string Label);
}
