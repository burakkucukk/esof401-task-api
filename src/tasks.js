// Task CRUD routes backed by an in-memory store (reset on every restart by design).
const express = require('express');
const { tasksActiveCount } = require('./metrics');

function seedTasks() {
  const now = new Date().toISOString();
  return [
    { id: 1, title: 'Write Dockerfile for the Task API', completed: true, createdAt: now },
    { id: 2, title: 'Set up GitHub Actions CI/CD pipeline', completed: false, createdAt: now },
    { id: 3, title: 'Build Grafana dashboard and alert rule', completed: false, createdAt: now },
  ];
}

function createTaskRouter() {
  const router = express.Router();
  const tasks = seedTasks();
  let nextId = tasks.length + 1;

  const updateGauge = () => tasksActiveCount.set(tasks.filter((t) => !t.completed).length);
  const findIndex = (id) => tasks.findIndex((t) => t.id === Number(id));
  const notFound = (req, res) => {
    req.log.warn({ taskId: req.params.id }, 'Task not found');
    res.status(404).json({ error: `Task ${req.params.id} not found` });
  };
  updateGauge();

  router.get('/', (req, res) => res.json(tasks));

  router.post('/', (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!title || title.length > 200) {
      req.log.warn('Task validation failed: title must be a non-empty string (max 200 chars)');
      return res.status(400).json({ error: 'title is required (1-200 characters)' });
    }
    const task = { id: nextId++, title, completed: false, createdAt: new Date().toISOString() };
    tasks.push(task);
    updateGauge();
    req.log.info({ taskId: task.id }, 'Task created');
    return res.status(201).json(task);
  });

  router.patch('/:id', (req, res) => {
    const i = findIndex(req.params.id);
    if (i === -1) return notFound(req, res);
    const { title, completed } = req.body ?? {};
    if (typeof title === 'string' && title.trim()) tasks[i].title = title.trim();
    // An explicit boolean sets the state; otherwise PATCH toggles it.
    tasks[i].completed = typeof completed === 'boolean' ? completed : !tasks[i].completed;
    updateGauge();
    req.log.info({ taskId: tasks[i].id }, 'Task updated');
    return res.json(tasks[i]);
  });

  router.delete('/:id', (req, res) => {
    const i = findIndex(req.params.id);
    if (i === -1) return notFound(req, res);
    const [removed] = tasks.splice(i, 1);
    updateGauge();
    req.log.info({ taskId: removed.id }, 'Task deleted');
    return res.status(204).end();
  });

  return router;
}

module.exports = { createTaskRouter };
