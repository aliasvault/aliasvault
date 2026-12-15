//-----------------------------------------------------------------------
// <copyright file="UnlockMethodController.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Controllers.V2.Security;

using AliasServerDb;
using AliasVault.Api.Controllers.Abstracts;
using AliasVault.Api.Helpers;
using AliasVault.Shared.Models.Enums;
using Asp.Versioning;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;

/// <summary>
/// The account's unlock methods, each with the Account Key encrypted for it.
/// </summary>
/// <param name="dbContextFactory">DbContext factory.</param>
/// <param name="userManager">UserManager.</param>
[ApiVersion("2")]
public class UnlockMethodController(IAliasServerDbContextFactory dbContextFactory, UserManager<AliasVaultUser> userManager) : AuthenticatedRequestController(userManager)
{
    /// <summary>
    /// Get every unlock method of the user with the Account Key encrypted for it, which clients cache for an offline unlock.
    /// </summary>
    /// <returns>The unlock methods with their revision.</returns>
    [HttpGet]
    public async Task<IActionResult> Get()
    {
        var user = await GetCurrentUserAsync();
        if (user == null)
        {
            return ApiError.Result(ApiErrorCode.NOT_AUTHENTICATED, 401);
        }

        await using var context = await dbContextFactory.CreateDbContextAsync();
        return Ok(await UnlockMethodHelper.GetResponseAsync(context, user));
    }
}
