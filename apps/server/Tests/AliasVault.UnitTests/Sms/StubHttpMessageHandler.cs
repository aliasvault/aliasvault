//-----------------------------------------------------------------------
// <copyright file="StubHttpMessageHandler.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.UnitTests.Sms;

using System.Net;
using System.Text;

/// <summary>
/// An HTTP handler that answers requests with fixed JSON bodies, in order, and records the requests it received.
/// Once the bodies run out, the last one is repeated.
/// </summary>
/// <param name="json">The response bodies.</param>
public sealed class StubHttpMessageHandler(params string[] json) : HttpMessageHandler
{
    /// <summary>
    /// Gets the requests received, as (method, URL).
    /// </summary>
    public List<(HttpMethod Method, Uri? Url)> Requests { get; } = [];

    /// <summary>
    /// Gets the bodies of the requests received, empty for requests without one.
    /// </summary>
    public List<string> RequestBodies { get; } = [];

    /// <inheritdoc />
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Requests.Add((request.Method, request.RequestUri));
        RequestBodies.Add(request.Content is null ? string.Empty : await request.Content.ReadAsStringAsync(cancellationToken));
        var body = json[Math.Min(Requests.Count, json.Length) - 1];
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
    }
}
