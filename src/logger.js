// Structured JSON logger (pino) writing one JSON object per line to stdout.
// Field names are shaped for Loki/Alloy: `timestamp`, `level` (as text), `message`.
const pino = require('pino');
const config = require('./config');

const logger = pino({
  // Keep test output quiet; LOG_LEVEL can override in any environment.
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  messageKey: 'message',
  base: { service: config.service, student: config.student, studentId: config.studentId },
  timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
  formatters: { level: (label) => ({ level: label }) },
  // Defence in depth: never let credentials reach the log pipeline.
  redact: {
    paths: ['password', 'token', 'authorization', 'headers.authorization', 'headers.cookie', '*.password', '*.token'],
    censor: '[REDACTED]',
  },
});

module.exports = logger;
