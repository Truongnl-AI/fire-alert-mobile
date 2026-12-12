import { buildApp } from './app.js';

async function main(): Promise<void> {
  const { app, repo, config, services } = buildApp();

  let outboxTimer: NodeJS.Timeout | null = null;
  let watchdogTimer: NodeJS.Timeout | null = null;
  let fallbackTimer: NodeJS.Timeout | null = null;

  if (config.enableBackgroundWorkers) {
    outboxTimer = setInterval(() => {
      services.notifications.processOutboxAndQueues().catch((err) => {
        console.error('[OutboxRelay] error:', err);
      });
    }, 500);

    watchdogTimer = setInterval(() => {
      services.watchdog.checkGateways().catch((err) => {
        console.error('[Watchdog] error:', err);
      });
    }, 15_000);

    fallbackTimer = setInterval(() => {
      services.notifications.checkFallbackHooks().catch((err) => {
        console.error('[FallbackHook] error:', err);
      });
    }, 10_000);
  }

  const shutdown = async () => {
    if (outboxTimer) clearInterval(outboxTimer);
    if (watchdogTimer) clearInterval(watchdogTimer);
    if (fallbackTimer) clearInterval(fallbackTimer);
    await app.close();
    await repo.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: config.port, host: config.host });
  console.log(
    `[FAM Backend] Listening on http://${config.host}:${config.port} (STORAGE_MODE=${config.storageMode})`,
  );
}

main().catch((err) => {
  console.error('[FAM Backend] Fatal startup error:', err);
  process.exit(1);
});
