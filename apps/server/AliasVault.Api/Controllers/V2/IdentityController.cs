//-----------------------------------------------------------------------
// <copyright file="IdentityController.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Controllers.V2;

using AliasServerDb;
using AliasServerDb.Factories;
using AliasVault.Api.Controllers.Abstracts;
using AliasVault.Api.Helpers;
using AliasVault.Api.Services.RateLimiting;
using AliasVault.Api.Services.RateLimiting.Helpers;
using AliasVault.Shared.Models.Enums;
using AliasVault.Shared.Models.WebApi.V2.Identity;
using Asp.Versioning;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Controller for generating identities taking into account existing information on the AliasVault server.
/// </summary>
/// <param name="userManager">UserManager instance.</param>
/// <param name="dbContextFactory">DbContextFactory instance.</param>
/// <param name="takenAliasLookupRateLimit">Limits how many taken addresses a caller may learn about.</param>
[ApiVersion("2")]
public class IdentityController(UserManager<AliasVaultUser> userManager, IAliasServerDbContextFactory dbContextFactory, TakenAliasLookupRateLimitService takenAliasLookupRateLimit) : AuthenticatedRequestController(userManager)
{
    /// <summary>
    /// Verify that provided email address is not already taken by another user.
    /// </summary>
    /// <param name="email">The full email address to check.</param>
    /// <returns>True if the email address is already taken, false otherwise.</returns>
    [HttpPost("checkemail/{email}")]
    public async Task<IActionResult> CheckEmail(string email)
    {
        var user = await GetCurrentUserAsync();
        if (user == null)
        {
            return ApiError.Result(ApiErrorCode.NOT_AUTHENTICATED, 401);
        }

        // Over the lookup limit a taken address reads as free; a later claim of it is still refused, this only slows down enumeration.
        bool isTaken = await EmailClaimExistsAsync(email) && takenAliasLookupRateLimit.TryRecord(user.Id, RegistrationCheckRateLimit.GetClientKey(HttpContext), EmailHelper.SanitizeEmail(email));
        return Ok(new CheckEmailResponse { IsTaken = isTaken });
    }

    /// <summary>
    /// Verify that provided email address is not already taken by another user.
    /// </summary>
    /// <param name="email">The email address to check.</param>
    /// <returns>True if the email address is already taken, false otherwise.</returns>
    private async Task<bool> EmailClaimExistsAsync(string email)
    {
        await using var context = await dbContextFactory.CreateDbContextAsync();

        var sanitizedEmail = EmailHelper.SanitizeEmail(email);
        var claimExists = await context.EmailClaims.FirstOrDefaultAsync(c => c.Address == sanitizedEmail);

        return claimExists != null;
    }
}
