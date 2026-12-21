// API tests: health, metrics, full CRUD flow, validation (400/404) and demo error (500).
const request = require('supertest');
const { createApp } = require('../src/app');

const app = createApp();

describe('Service endpoints', () => {
  test('GET / returns service info with student identity', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ version: '1.0.0', student: 'Burak Küçük', studentId: '20232022872' });
  });

  test('GET /health returns ok status', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', version: '1.0.0', student: 'Burak Küçük', studentId: '20232022872' });
    expect(typeof res.body.uptime).toBe('number');
    expect(new Date(res.body.timestamp).toString()).not.toBe('Invalid Date');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  test('GET /metrics exposes default and custom Prometheus metrics', async () => {
    await request(app).get('/api/tasks'); // ensure at least one labelled sample exists
    const res = await request(app).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/plain/);
    expect(res.text).toContain('http_requests_total');
    expect(res.text).toContain('http_request_duration_seconds_bucket');
    expect(res.text).toContain('tasks_active_count');
    expect(res.text).toContain('process_cpu_user_seconds_total');
    expect(res.text).toMatch(/http_requests_total\{method="GET",route="\/api\/tasks",status_code="200"/);
  });
});

describe('Task CRUD flow', () => {
  let createdId;

  test('GET /api/tasks lists the 3 seeded tasks', async () => {
    const res = await request(app).get('/api/tasks');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(3);
  });

  test('POST /api/tasks creates a task', async () => {
    const res = await request(app).post('/api/tasks').send({ title: '  Prepare final report  ' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ title: 'Prepare final report', completed: false });
    createdId = res.body.id;
  });

  test('PATCH /api/tasks/:id toggles completed, or sets it explicitly', async () => {
    const toggled = await request(app).patch(`/api/tasks/${createdId}`).send({});
    expect(toggled.status).toBe(200);
    expect(toggled.body.completed).toBe(true);

    const explicit = await request(app).patch(`/api/tasks/${createdId}`).send({ completed: false, title: 'Renamed' });
    expect(explicit.body).toMatchObject({ completed: false, title: 'Renamed' });
  });

  test('tasks_active_count gauge reflects store state', async () => {
    const res = await request(app).get('/metrics');
    // Seed has 2 open tasks + the 1 open task created above.
    expect(res.text).toMatch(/tasks_active_count\{app="esof401-task-api"\} 3/);
  });

  test('DELETE /api/tasks/:id removes the task', async () => {
    expect((await request(app).delete(`/api/tasks/${createdId}`)).status).toBe(204);
    const list = await request(app).get('/api/tasks');
    expect(list.body.find((t) => t.id === createdId)).toBeUndefined();
  });
});

describe('Validation and errors', () => {
  test.each([[{}], [{ title: '' }], [{ title: '   ' }], [{ title: 42 }], [{ title: 'x'.repeat(201) }]])(
    'POST /api/tasks with %j returns 400',
    async (body) => {
      const res = await request(app).post('/api/tasks').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error).toBeDefined();
    },
  );

  test('malformed JSON body returns 400, not 500', async () => {
    const res = await request(app).post('/api/tasks').set('Content-Type', 'application/json').send('{"title":');
    expect(res.status).toBe(400);
  });

  test('PATCH and DELETE on a missing id return 404', async () => {
    expect((await request(app).patch('/api/tasks/9999').send({})).status).toBe(404);
    expect((await request(app).delete('/api/tasks/9999')).status).toBe(404);
  });

  test('unknown route returns 404', async () => {
    expect((await request(app).get('/does-not-exist')).status).toBe(404);
  });

  test('GET /api/demo/error returns 500 with a request id', async () => {
    const res = await request(app).get('/api/demo/error');
    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ error: 'Internal Server Error' });
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
  });

  test('GET /api/demo/slow takes 600-1200 ms', async () => {
    const res = await request(app).get('/api/demo/slow');
    expect(res.status).toBe(200);
    expect(res.body.delayMs).toBeGreaterThanOrEqual(600);
    expect(res.body.delayMs).toBeLessThanOrEqual(1200);
  });
});
