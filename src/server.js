// Process entry point: start HTTP server and shut down gracefully on SIGTERM/SIGINT
// (docker stop sends SIGTERM; we close open connections before exiting).
const config = require('./config');
const logger = require('./logger');
const { createApp } = require('./app');

const server = createApp().listen(config.port, () => {
  logger.info({ port: config.port, version: config.version }, `Server listening on port ${config.port}`);
});

function shutdown(signal) {
  logger.info(`${signal} received, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
