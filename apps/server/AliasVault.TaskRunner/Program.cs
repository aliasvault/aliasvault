//-----------------------------------------------------------------------
// <copyright file="Program.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

using System.Reflection;
using AliasServerDb;
using AliasServerDb.Configuration;
using AliasVault.Logging;
using AliasVault.Shared.Server.Services;
using AliasVault.Sms;
using AliasVault.Sms.Providers;
using AliasVault.TaskRunner.Tasks;
using AliasVault.TaskRunner.Workers;
using AliasVault.WorkerStatus.ServiceExtensions;

var builder = Host.CreateApplicationBuilder(args);
builder.Configuration.AddJsonFile("appsettings.json", optional: false, reloadOnChange: true);
builder.Configuration.AddJsonFile($"appsettings.{builder.Environment.EnvironmentName}.json", optional: true, reloadOnChange: true);
builder.Services.ConfigureLogging(builder.Configuration, Assembly.GetExecutingAssembly().GetName().Name!, "../../logs");

builder.Services.AddAliasVaultDatabaseConfiguration(builder.Configuration);

// -----------------------------------------------------------------------
// Register hosted services via Status library wrapper in order to monitor and control (start/stop) them via the database.
// -----------------------------------------------------------------------
builder.Services.AddMemoryCache();
builder.Services.AddSingleton<ServerSettingsService>();

// Define the tasks that will be executed by the TaskRunner.
builder.Services.AddMaintenanceTasks();

builder.Services.AddStatusHostedService<TaskRunnerWorker, AliasServerDbContext>(Assembly.GetExecutingAssembly().GetName().Name!);

// Poll the SMS provider for inbound messages when it is connected in pull mode (servers not reachable from the internet).
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<ISmsProviderFactory>(new SmsProviderFactory(new HttpClient(new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.FromMinutes(15) })));
builder.Services.AddSingleton<ISmsSecrets, ServerSmsSecrets>();
builder.Services.AddSingleton<SmsConnectionService>();
builder.Services.AddSingleton<SmsIngestService>();
builder.Services.AddSingleton<SmsPollingService>();
builder.Services.AddHostedService<SmsPollingWorker>();

var host = builder.Build();

using (var scope = host.Services.CreateScope())
{
    var container = scope.ServiceProvider;
    var factory = container.GetRequiredService<IAliasServerDbContextFactory>();
    var logger = container.GetRequiredService<ILogger<Program>>();
    await using var context = await factory.CreateDbContextAsync();

    // Wait for migrations to be applied (API project runs them centrally)
    await context.WaitForDatabaseReadyAsync(logger);
}

await host.RunAsync();
