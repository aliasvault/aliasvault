//-----------------------------------------------------------------------
// <copyright file="DirectPrivateNetworkOnlyAttribute.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Filters;

using AliasVault.Auth.IpAddress;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

#if DEBUG

/// <summary>
/// Answers 404 to requests from a public address or with proxy headers.
/// Only used by the local E2E test endpoints in TestController, compiled in DEBUG builds only.
/// </summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class DirectPrivateNetworkOnlyAttribute : ActionFilterAttribute
{
    /// <inheritdoc />
    public override void OnActionExecuting(ActionExecutingContext context)
    {
        var headers = context.HttpContext.Request.Headers;
        var isProxied = headers.ContainsKey("X-Forwarded-For") || headers.ContainsKey("X-Real-IP");
        if (isProxied || !IpRangeUtility.IsPrivate(context.HttpContext.Connection.RemoteIpAddress))
        {
            context.Result = new NotFoundResult();
        }
    }
}
#endif
