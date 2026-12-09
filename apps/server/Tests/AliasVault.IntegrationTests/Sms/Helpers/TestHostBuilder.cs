//-----------------------------------------------------------------------
// <copyright file="TestHostBuilder.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.IntegrationTests.Sms.Helpers;

using AliasVault.Sms;
using AliasVault.Sms.Providers;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

/// <summary>
/// Builds a host with the SMS ingest and number pool services against a temporary database.
/// </summary>
public class TestHostBuilder : AbstractTestHostBuilder
{
    /// <summary>
    /// The public webhook base URL the tests configure.
    /// </summary>
    public const string WebhookBaseUrl = "https://vault.example.tld/api";

    /// <summary>
    /// Gets the fake provider the pool service talks to.
    /// </summary>
    public FakeSmsProvider Provider { get; } = new();

    /// <summary>
    /// Gets the secrets the connection reads the auth token from.
    /// </summary>
    public FakeSmsSecrets Secrets { get; } = new();

    /// <summary>
    /// Builds the SMS test host, with a connection to the fake provider stored in the server settings.
    /// </summary>
    /// <returns>IHost.</returns>
    public IHost Build()
    {
        var builder = CreateBuilder();
        builder.ConfigureServices((context, services) =>
        {
            services.AddSingleton(TimeProvider.System);
            services.AddSingleton<ISmsProviderFactory>(new FakeSmsProviderFactory(Provider));
            services.AddSingleton<ISmsSecrets>(Secrets);
            services.AddSingleton<SmsConnectionService>();
            services.AddSingleton<SmsIngestService>();
            services.AddSingleton<PhoneNumberPoolService>();
            services.AddSingleton<SmsPollingService>();
        });

        var host = builder.Build();
        host.Services.GetRequiredService<SmsConnectionService>()
            .SaveAsync(new SmsConfig { Provider = FakeSmsProvider.ProviderName, WebhookBaseUrl = new Uri(WebhookBaseUrl) })
            .GetAwaiter()
            .GetResult();
        return host;
    }
}
