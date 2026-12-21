// Express application: observability middleware, health/metrics, task API, demo endpoints.
const crypto = require('node:crypto');
const express = require('express');
const config = require('./config');
const logger = require('./logger');
const { register, httpRequestsTotal, httpRequestDuration } = require('./metrics');
const { createTaskRouter } = require('./tasks');

const startedAt = Date.now();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // Per-request id, child logger, and one access-log line + metrics when the response finishes.
  app.use((req, res, next) => {
    const incoming = req.get('x-request-id');
    const requestId = incoming && /^[\w-]{1,64}$/.test(incoming) ? incoming : crypto.randomUUID();
    const start = process.hrtime.bigint();
    res.setHeader('x-request-id', requestId);
    const path = req.path; // captured now: sub-routers rewrite req.path later
    req.log = logger.child({ requestId, method: req.method, path });

    res.on('finish', () => {
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      // Use the route template (e.g. /api/tasks/:id) to keep label cardinality low.
      const route = req.route ? (req.baseUrl + req.route.path).replace(/(.)\/$/, '$1') : 'unmatched';
      const labels = { method: req.method, route, status_code: res.statusCode };
      httpRequestsTotal.inc(labels);
      httpRequestDuration.observe(labels, seconds);

      if (path === '/metrics' || path === '/health') return; // skip scrape/probe noise
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      req.log[level](
        { statusCode: res.statusCode, durationMs: Math.round(seconds * 1000 * 100) / 100 },
        'Request completed',
      );
    });
    next();
  });

  // Registered after the middleware above so body-parse errors are still logged and counted.
  app.use(express.json({ limit: '10kb' }));

  app.get('/', (req, res) => {
    res.json({
      message: 'Welcome to the ESOF401 Task Tracker API',
      service: config.service,
      version: config.version,
      student: config.student,
      studentId: config.studentId,
      endpoints: ['/health', '/metrics', '/api/tasks', '/api/demo/slow', '/api/demo/error'],
    });
  });

  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      uptime: Math.round((Date.now() - startedAt) / 1000),
      timestamp: new Date().toISOString(),
      version: config.version,
      student: config.student,
      studentId: config.studentId,
    });
  });

  app.get('/metrics', async (req, res) => {
    res.set('Content-Type', register.contentType);
    res.send(await register.metrics());
  });

  app.use('/api/tasks', createTaskRouter());

  // Demo: random 600-1200 ms latency to make the latency panels move.
  app.get('/api/demo/slow', async (req, res) => {
    const delayMs = 600 + Math.floor(Math.random() * 601);
    await sleep(delayMs);
    req.log.warn({ delayMs }, `Slow response simulated (${delayMs} ms)`);
    res.json({ message: 'This response was intentionally slow', delayMs });
  });

  // Demo: thrown error is handled by the error middleware below -> HTTP 500.
  app.get('/api/demo/error', () => {
    throw new Error('Intentional demo failure for monitoring/alerting');
  });

  app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

  // eslint-disable-next-line no-unused-vars -- Express needs the 4-argument signature.
  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) {
      req.log.error({ errorType: err.name }, `Unhandled error: ${err.message}`);
      return res.status(500).json({ error: 'Internal Server Error', requestId: res.get('x-request-id') });
    }
    req.log.warn(`Client error: ${err.message}`); // e.g. malformed JSON body
    return res.status(status).json({ error: err.expose ? err.message : 'Bad Request' });
  });

  return app;
}

module.exports = { createApp };
