'use strict';
const config = require('./config');
const db = require('./db');
const { migrate } = require('./migrate');
const { createApp } = require('./app');

async function main() {
  await db.waitForDb();
  await migrate();
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`ClinicFlow API listening on port ${config.port}`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down`);
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('failed to start:', err);
  process.exit(1);
});
