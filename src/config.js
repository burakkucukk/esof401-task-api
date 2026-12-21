// Central, non-secret application identity. Shared by logs, /health and /.
const { version } = require('../package.json');

module.exports = {
  service: 'esof401-task-api',
  version,
  student: 'Burak Küçük',
  studentId: '20232022872',
  port: Number(process.env.PORT) || 3000,
};
