//-----------------------------------------------------------------------
// <copyright file="SmsController.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Controllers.V2.Sms;

using AliasServerDb;
using AliasVault.Api.Controllers.Abstracts;
using AliasVault.Api.Helpers;
using AliasVault.Auth.IpAddress;
using AliasVault.Shared.Models.Enums;
using AliasVault.Shared.Models.WebApi;
using AliasVault.Shared.Models.WebApi.V2.Sms;
using Asp.Versioning;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// The caller's phone numbers and the SMS messages they received. Messages are returned encrypted, with their
/// symmetric key encrypted for the caller's delivery keys, the same way as emails.
/// </summary>
/// <param name="dbContextFactory">DbContext factory.</param>
/// <param name="userManager">UserManager instance.</param>
/// <param name="ipBlockListService">IpBlockListService used to shadow-block retrieval from blocked IPs, as for email.</param>
[ApiVersion("2")]
public class SmsController(IAliasServerDbContextFactory dbContextFactory, UserManager<AliasVaultUser> userManager, IpBlockListService ipBlockListService) : AuthenticatedRequestController(userManager)
{
    /// <summary>
    /// Highest page the inbox serves.
    /// </summary>
    private const int MaxInboxPage = 1000;

    /// <summary>
    /// Returns the phone numbers assigned to the caller.
    /// </summary>
    /// <returns>The numbers.</returns>
    [HttpGet("numbers", Name = "GetPhoneNumbers")]
    public async Task<IActionResult> GetPhoneNumbers()
    {
        await using var context = await dbContextFactory.CreateDbContextAsync();
        var user = await GetCurrentUserAsync();
        if (user is null)
        {
            return ApiError.Result(ApiErrorCode.NOT_AUTHENTICATED, 401);
        }

        // Numbers of every vault the caller can open: their personal vault and the shared vaults they are a member of.
        var scope = await ManifestAccessHelper.ResolveScopeAsync(context, user.Id, user.PersonalGroupId);
        var accessible = ManifestAccessHelper.AccessibleManifests(context, scope);
        var numbers = await context.PhoneNumbers
            .AsNoTracking()
            .Where(p => p.State == PhoneNumberState.Assigned && p.VaultManifestId != null && accessible.Any(m => m.ManifestId == p.VaultManifestId))
            .OrderBy(p => p.Number)
            .Select(p => new PhoneNumberApiModel
            {
                Id = p.Id,
                Number = p.Number,
                AssignedAt = p.AssignedAt,
                VaultManifestId = p.VaultManifestId!.Value,
                IsShared = p.VaultManifest!.OwnerGroup.Type == GroupType.Shared,
            })
            .ToListAsync();

        return Ok(numbers);
    }

    /// <summary>
    /// Returns the newest SMS messages the caller can decrypt, paged.
    /// </summary>
    /// <param name="page">The page number, starting at 1.</param>
    /// <param name="pageSize">The number of messages per page, at most 50.</param>
    /// <returns>One page of messages.</returns>
    [HttpGet(Name = "GetSmsInbox")]
    public async Task<IActionResult> GetInbox([FromQuery] int page = 1, [FromQuery] int pageSize = 50)
    {
        await using var context = await dbContextFactory.CreateDbContextAsync();
        var user = await GetCurrentUserAsync();
        if (user is null)
        {
            return ApiError.Result(ApiErrorCode.NOT_AUTHENTICATED, 401);
        }

        pageSize = Math.Clamp(pageSize, 1, 50);
        page = Math.Clamp(page, 1, MaxInboxPage);

        // Shadow-block: when active, only messages received before the block took effect are visible.
        var shadowCutoff = await ipBlockListService.GetShadowBlockCutoffAsync(user, IpAddressUtility.GetRawIpAddressFromContext(HttpContext));

        // A message is the caller's when it carries a key for a vault the caller can open, whatever the number's assignment is now.
        var decryptableKeyIds = await EmailAccessHelper.ResolveDecryptableKeyIdsAsync(context, user.Id);
        var query = context.SmsMessages.AsNoTracking().Where(m => m.DecryptionKeys.Any(d => decryptableKeyIds.Contains(d.VaultManifestDeliveryKeyId)));
        if (shadowCutoff is not null)
        {
            query = query.Where(m => m.DateSystem <= shadowCutoff.Value);
        }

        var totalRecords = await query.CountAsync();
        var rows = await query
            .OrderByDescending(m => m.DateSystem)
            .ThenByDescending(m => m.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(m => new
            {
                Message = new SmsMessageApiModel
                {
                    Id = m.Id,
                    To = m.PhoneNumber.Number,
                    From = m.From,
                    Body = m.Body,
                    DateSystem = m.DateSystem,
                },
                DecryptionKeys = m.DecryptionKeys.Where(d => decryptableKeyIds.Contains(d.VaultManifestDeliveryKeyId)).Select(d => new { d.VaultManifestDeliveryKeyId, d.EncryptedSymmetricKey }).ToList(),
            })
            .ToListAsync();

        // The key table and decryption key format are shared with email, so clients decrypt messages the same way.
        var keyTable = await EmailKeyTable.BuildAsync(context, rows.SelectMany(r => r.DecryptionKeys.Select(d => d.VaultManifestDeliveryKeyId)));
        var messages = rows.ConvertAll(r =>
        {
            r.Message.DecryptionKeys = keyTable.ToApiModels(r.DecryptionKeys.Select(d => (d.VaultManifestDeliveryKeyId, d.EncryptedSymmetricKey)));
            return r.Message;
        });

        return Ok(new SmsInboxResponse
        {
            CurrentPage = page,
            PageSize = pageSize,
            TotalRecords = totalRecords,
            PublicKeys = keyTable.PublicKeys,
            Messages = messages,
        });
    }

    /// <summary>
    /// Deletes an SMS message the caller can decrypt.
    /// </summary>
    /// <param name="id">The message ID.</param>
    /// <returns>OK, or SMS_NOT_FOUND when the message does not exist or is not the caller's.</returns>
    [HttpDelete("{id:int}", Name = "DeleteSms")]
    public async Task<IActionResult> DeleteSms(int id)
    {
        await using var context = await dbContextFactory.CreateDbContextAsync();
        var user = await GetCurrentUserAsync();
        if (user is null)
        {
            return ApiError.Result(ApiErrorCode.NOT_AUTHENTICATED, 401);
        }

        var decryptableKeyIds = await EmailAccessHelper.ResolveDecryptableKeyIdsAsync(context, user.Id);
        var message = await context.SmsMessages.FirstOrDefaultAsync(m => m.Id == id && m.DecryptionKeys.Any(d => decryptableKeyIds.Contains(d.VaultManifestDeliveryKeyId)));
        if (message is null)
        {
            return ApiError.Result(ApiErrorCode.SMS_NOT_FOUND, 404);
        }

        // The decryption keys are removed by cascade.
        context.SmsMessages.Remove(message);
        await context.SaveChangesAsync();
        return Ok();
    }
}
