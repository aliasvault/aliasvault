//-----------------------------------------------------------------------
// <copyright file="OrphanedSmsCleanupTask.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.TaskRunner.Tasks;

using AliasServerDb;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Removes SMS data left behind when vaults or their delivery keys are deleted: messages no remaining key can
/// decrypt, and numbers still marked assigned to a vault that no longer exists.
/// </summary>
public class OrphanedSmsCleanupTask : IMaintenanceTask
{
    private readonly ILogger<OrphanedSmsCleanupTask> _logger;
    private readonly IAliasServerDbContextFactory _dbContextFactory;

    /// <summary>
    /// Initializes a new instance of the <see cref="OrphanedSmsCleanupTask"/> class.
    /// </summary>
    /// <param name="logger">The logger.</param>
    /// <param name="dbContextFactory">The database context factory.</param>
    public OrphanedSmsCleanupTask(
        ILogger<OrphanedSmsCleanupTask> logger,
        IAliasServerDbContextFactory dbContextFactory)
    {
        _logger = logger;
        _dbContextFactory = dbContextFactory;
    }

    /// <inheritdoc />
    public string Name => "Orphaned SMS Cleanup";

    /// <inheritdoc />
    public async Task ExecuteAsync(CancellationToken cancellationToken)
    {
        await using var dbContext = await _dbContextFactory.CreateDbContextAsync(cancellationToken);

        // Delete all messages without a single remaining decryption key; no user can read or delete them anymore.
        var deletedCount = await dbContext.SmsMessages
            .Where(x => !x.DecryptionKeys.Any())
            .ExecuteDeleteAsync(cancellationToken);

        // Deleting a vault only clears the number's vault, so put those numbers back in the pool as available.
        var now = DateTime.UtcNow;
        var releasedCount = await dbContext.PhoneNumbers
            .Where(x => x.State == PhoneNumberState.Assigned && x.VaultManifestId == null)
            .ExecuteUpdateAsync(
                s => s.SetProperty(x => x.State, PhoneNumberState.Available)
                    .SetProperty(x => x.AssignedAt, (DateTime?)null)
                    .SetProperty(x => x.UpdatedAt, now),
                cancellationToken);

        _logger.LogInformation("Deleted {Count} SMS messages that no remaining key can decrypt and returned {Released} phone numbers of deleted vaults to the pool.", deletedCount, releasedCount);
    }
}
