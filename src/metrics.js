// Prometheus metrics: Node.js defaults + RED-style HTTP metrics + a business gauge.
const client = require('prom-client');

const register = new client.Registry();
register.setDefaultLabels({ app: 'esof401-task-api' });
client.collectDefaultMetrics({ register });

const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 1.5, 2.5, 5],
  registers: [register],
});

const tasksActiveCount = new client.Gauge({
  name: 'tasks_active_count',
  help: 'Number of tasks that are not completed yet',
  registers: [register],
});

module.exports = { register, httpRequestsTotal, httpRequestDuration, tasksActiveCount };
