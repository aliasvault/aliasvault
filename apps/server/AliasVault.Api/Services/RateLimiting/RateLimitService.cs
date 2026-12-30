//-----------------------------------------------------------------------
// <copyright file="RateLimitService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Services.RateLimiting;

using AliasServerDb;
using AliasServerDb.Factories;
using AliasServerDb.Models;
using AliasVault.Api.Services.RateLimiting.Helpers;
using AliasVault.Api.Services.RateLimiting.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

/// <summary>
/// Resolves the rate-limit rules that apply to an account, identified by its personal group. Rules are read from the
/// RateLimits table and cached in memory briefly so the vault-sync hot path does not hit the database on every request.
/// </summary>
/// <param name="dbContextFactory">IDbContextFactory instance.</param>
/// <param name="cache">IMemoryCache instance used to cache the enabled rules.</param>
/// <param name="timeProvider">TimeProvider instance.</param>
public class RateLimitService(IAliasServerDbContextFactory dbContextFactory, IMemoryCache cache, TimeProvider timeProvider)
{
    private const int CacheDurationSeconds = 60;

    private const string EnabledRulesCacheKey = "RateLimits_EnabledRules";

    /// <summary>
    /// Gets the limits that apply to the given group for the given limit type.
    /// </summary>
    /// <param name="group">The group to get limits for.</param>
    /// <param name="limitType">The limit type to get limits for.</param>
    /// <returns>The limits that must all be satisfied. Empty means no limit applies.</returns>
    public async Task<IReadOnlyList<EffectiveRateLimit>> GetLimitsAsync(Group group, RateLimitType limitType)
    {
        var rules = await GetEnabledRulesAsync();
        return RateLimitResolver.Resolve(rules, group, limitType, timeProvider.GetUtcNow().UtcDateTime);
    }

    /// <summary>
    /// Gets how many aliases each account may still add across its personal manifest and the shared manifests it owns. Accounts
    /// without an alias limit are absent (unlimited), and the strictest of several limits wins.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="groupIds">The personal groups of the accounts to check.</param>
    /// <returns>Remaining alias amount per group, for the groups that have limits at all.</returns>
    public async Task<Dictionary<Guid, int>> GetRemainingAliasAllowancesAsync(AliasServerDbContext context, IEnumerable<Guid> groupIds)
    {
        var subjectIds = groupIds.Distinct().ToList();
        var subjects = await context.Groups.Where(g => subjectIds.Contains(g.Id)).ToListAsync();

        var remaining = new Dictionary<Guid, int>();
        foreach (var group in subjects)
        {
            var groupId = group.Id;
            var limits = await GetLimitsAsync(group, RateLimitType.AliasCreation);
            if (limits.Count == 0)
            {
                continue;
            }

            var countedGroupIds = await context.GroupMembers.Where(m => m.Role == GroupRole.Owner && m.User.PersonalGroupId == groupId).Select(m => m.GroupId).ToListAsync();
            countedGroupIds.Add(groupId);
            foreach (var limit in limits)
            {
                int currentCount;
                if (limit.WindowSeconds == 0)
                {
                    // Global absolute cap: every claim in a manifest the account owns, removed ones included.
                    currentCount = await context.EmailClaims.CountAsync(c => countedGroupIds.Contains(c.VaultManifest!.OwnerGroupId));
                }
                else
                {
                    // Time-based cap: aliases created within the rolling window (create-then-delete still counts).
                    var windowStart = timeProvider.GetUtcNow().UtcDateTime.AddSeconds(-limit.WindowSeconds);
                    currentCount = await context.EmailClaims.CountAsync(c => c.CreatedAt >= windowStart && countedGroupIds.Contains(c.VaultManifest!.OwnerGroupId));
                }

                var allowed = limit.MaxCount - currentCount;
                remaining[groupId] = remaining.TryGetValue(groupId, out var existing) ? Math.Min(existing, allowed) : allowed;
            }
        }

        return remaining;
    }

    /// <summary>
    /// Drops the cached rules, so a changed rule applies on the next request.
    /// </summary>
    public void ClearCache() => cache.Remove(EnabledRulesCacheKey);

    /// <summary>
    /// Returns the enabled rules from cache, refreshing at most once every <see cref="CacheDurationSeconds"/>.
    /// </summary>
    /// <returns>The list of enabled rules.</returns>
    private async Task<List<RateLimit>> GetEnabledRulesAsync()
    {
        if (cache.TryGetValue(EnabledRulesCacheKey, out List<RateLimit>? cached) && cached is not null)
        {
            return cached;
        }

        await using var dbContext = await dbContextFactory.CreateDbContextAsync();
        var rules = await dbContext.RateLimits
            .AsNoTracking()
            .Where(x => x.Enabled)
            .ToListAsync();

        cache.Set(EnabledRulesCacheKey, rules, TimeSpan.FromSeconds(CacheDurationSeconds));
        return rules;
    }
}
