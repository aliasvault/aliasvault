//-----------------------------------------------------------------------
// <copyright file="SmsPollingWorker.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.TaskRunner.Workers;

using AliasVault.Sms;

/// <summary>
/// Polls the SMS provider for inbound messages on the interval set on the admin page, while the provider is
/// connected in pull mode. Otherwise it checks the connection again every idle interval, so switching to pull mode
/// takes effect without a restart. The TaskRunner runs as a single instance, so messages are polled once.
/// </summary>
/// <param name="poller">The SMS polling service.</param>
/// <param name="logger">The logger.</param>
public sealed class SmsPollingWorker(SmsPollingService poller, ILogger<SmsPollingWorker> logger) : BackgroundService
{
    /// <summary>
    /// Time between connection checks while no provider is connected in pull mode.
    /// </summary>
    private static readonly TimeSpan IdleInterval = TimeSpan.FromSeconds(30);

    /// <inheritdoc />
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            var delay = IdleInterval;
            try
            {
                var result = await poller.PollAsync(stoppingToken);
                if (result.IsActive)
                {
                    delay = result.Interval;
                    if (result.Stored > 0)
                    {
                        logger.LogInformation("Stored {Count} polled SMS message(s).", result.Stored);
                    }
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                // Keep polling: a database or provider outage should not stop message delivery for good.
                logger.LogError(ex, "Polling the SMS provider failed.");
            }

            await Task.Delay(delay, stoppingToken);
        }
    }
}
