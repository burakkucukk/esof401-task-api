# ESOF401 — From Code to Production: Package, Deploy and Observe a Small Application

| | |
|---|---|
| **Student** | Burak Küçük |
| **Student ID** | 20232022872 |
| **Department** | Software Engineering, İstanbul Nişantaşı Üniversitesi |
| **Course** | ESOF401 Software Deployment and Maintenance — Final Project |

A small **Task Tracker REST API** (Node.js 24 LTS + Express) that is packaged with Docker, built and published by a GitHub Actions CI/CD pipeline, and observed with Prometheus metrics, Grafana dashboards and alerts, and centralised JSON logs in Grafana Loki (collected by Grafana Alloy).

## Tools by phase

| Phase | Goal | Tools |
|---|---|---|
| 1. Packaging | Reproducible, runnable artefact | Docker (`node:24-alpine`, non-root, `HEALTHCHECK`), Docker Compose |
| 2. Deployment / CI-CD | Test and publish every change automatically | GitHub Actions → GitHub Container Registry (`ghcr.io`) |
| 3. Monitoring | Metrics, dashboard, alerting | `prom-client` → Prometheus → Grafana (provisioned dashboard + alert rules) |
| 4. Logging (bonus) | Centralised, searchable logs | Structured JSON logs (`pino`) → **Grafana Alloy** → Grafana Loki → Grafana |

> **Why Alloy and not Promtail?** Promtail reached end-of-life on **2 March 2026** and receives no further fixes. Grafana Alloy is its official successor, so this project uses Alloy (`discovery.docker` → `loki.source.docker` → `loki.process` → `loki.write`).

## Architecture

```mermaid
flowchart LR
  subgraph CICD["Phase 2: CI/CD"]
    dev["Developer<br/>git push"] --> gh["GitHub repo<br/>(main)"]
    gh --> ci["GitHub Actions<br/>build-and-test"]
    ci --> pkg["GitHub Actions<br/>package-and-push"]
    pkg --> ghcr[("GHCR<br/>esof401-task-api:latest / :sha")]
  end

  subgraph Stack["Docker Compose stack (bridge network: observability)"]
    api["task-api<br/>Node.js 24 + Express<br/>:3000"]
    prom["Prometheus<br/>:9090"]
    alloy["Grafana Alloy<br/>:12345"]
    loki["Grafana Loki<br/>:3100"]
    graf["Grafana<br/>:3001<br/>dashboard + alerts"]

    api -- "/metrics (scrape 15s)" --> prom
    api -- "stdout JSON logs<br/>(Docker json-file)" --> alloy
    alloy -- "push /loki/api/v1/push" --> loki
    prom --> graf
    loki --> graf
  end

  ghcr -. "docker pull" .-> api
  user(["User / curl /<br/>generate-traffic.sh"]) --> api
```

## Repository layout

```
src/                     Express app (config, logger, metrics, tasks, app, server)
tests/api.test.js        Jest + Supertest tests
Dockerfile, .dockerignore
docker-compose.yml       5 services: task-api, prometheus, loki, alloy, grafana
monitoring/prometheus.yml
logging/loki-config.yml  Loki 3.x single binary (TSDB + filesystem, schema v13)
logging/config.alloy     Alloy log pipeline
grafana/provisioning/    datasources, dashboard (JSON) and alert rules
.github/workflows/ci-cd.yml
.devcontainer/           GitHub Codespaces setup (Docker-in-Docker)
scripts/generate-traffic.sh
```

## Quick start

### Option A: Docker Desktop (Windows / macOS / Linux)

```bash
git clone https://github.com/burakkucukk/esof401-task-api.git
cd esof401-task-api
cp .env.example .env          # optional: change the Grafana admin password
docker compose up -d --build
docker compose ps             # wait until task-api, prometheus and grafana show "healthy"
bash scripts/generate-traffic.sh
```

Then open Grafana at <http://localhost:3001>. The dashboard is set as the home page.

### Option B: GitHub Codespaces

1. On GitHub, click **Code → Codespaces → Create codespace on main**. The dev container installs Node 24 and Docker-in-Docker, then runs `npm ci`.
2. In the Codespace terminal run `docker compose up -d --build` and then `bash scripts/generate-traffic.sh`.
3. Open the **Ports** tab. Ports 3000, 3001, 9090 and 3100 are forwarded automatically, and Grafana (3001) opens in the browser.

### Stop / clean up

```bash
docker compose down        # stop (data volumes are kept)
docker compose down -v     # stop and delete Prometheus/Loki/Grafana data
```

## Ports

| Service | URL | Notes |
|---|---|---|
| Task API | <http://localhost:3000> | the application |
| Grafana | <http://localhost:3001> | dashboard, alerts, Explore (logs) |
| Prometheus | <http://localhost:9090> | metrics, targets |
| Loki | <http://localhost:3100> | log storage API (no UI; use Grafana) |
| Alloy UI | <http://localhost:12345> | live view of the log pipeline graph |

## API endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/` | Welcome JSON: service, version `1.0.0`, student name and ID |
| GET | `/health` | `{ status, uptime, timestamp, version, student, studentId }` |
| GET | `/metrics` | Prometheus metrics (Node.js defaults + custom metrics below) |
| GET | `/api/tasks` | List tasks (in-memory, 3 seeded tasks) |
| POST | `/api/tasks` | Create a task: `{"title": "..."}` → 201, or 400 + `warn` log if invalid |
| PATCH | `/api/tasks/:id` | Update `title` / `completed` (toggles if `completed` is omitted) → 200, or 404 + `warn` |
| DELETE | `/api/tasks/:id` | Delete → 204, or 404 + `warn` |
| GET | `/api/demo/slow` | Random 600–1200 ms delay (`warn` log), for latency graphs |
| GET | `/api/demo/error` | Intentional HTTP 500 (`error` log), for error graphs and the alert |

**Custom metrics:** `http_requests_total{method,route,status_code}` (Counter), `http_request_duration_seconds` (Histogram), `tasks_active_count` (Gauge). The `route` label uses the route *template* (`/api/tasks/:id`), not the raw URL, so label cardinality stays low.

**Log format.** Every line is a single JSON object on stdout:

```json
{"level":"error","timestamp":"2026-12-21T13:54:24.831Z","service":"esof401-task-api","student":"Burak Küçük","studentId":"20232022872","requestId":"1382728e-…","method":"GET","path":"/api/demo/error","statusCode":500,"durationMs":0.61,"message":"Request completed"}
```

Each request gets a `requestId` (also returned in the `x-request-id` response header), so all log lines of one request can be correlated.

## Tests and demo traffic

```bash
npm install          # or: npm ci
npm test             # Jest + Supertest: health, metrics, CRUD, 400/404, 500, slow endpoint
npm run lint         # ESLint
bash scripts/generate-traffic.sh            # ~40 CRUD calls, slow, 400/404 and 500 requests
bash scripts/generate-traffic.sh http://other-host:3000
```

## CI/CD pipeline (`.github/workflows/ci-cd.yml`)

| Job | Runs on | Steps |
|---|---|---|
| `build-and-test` | every push and pull request to `main` | checkout → Node 24 → `npm ci` → ESLint → `node --check` → `npm test` |
| `package-and-push` | after `build-and-test` succeeds | Docker Buildx build. **Only on push to `main`:** log in to `ghcr.io` with the built-in `GITHUB_TOKEN` and push `ghcr.io/burakkucukk/esof401-task-api:latest` and `:<commit-sha>` |

Pull requests build the image but never push it. Workflow permissions are limited to `contents: read` and `packages: write`.

Run the published image without cloning:

```bash
docker run -p 3000:3000 ghcr.io/burakkucukk/esof401-task-api:latest
```

> The first push creates the GHCR package as **private**. To pull it without logging in, set its visibility to public under *GitHub → Packages → esof401-task-api → Package settings*.

## Monitoring: Prometheus and Grafana

- **Prometheus** (<http://localhost:9090/targets>): the `task-api` and `prometheus` targets should both be **UP**. Example queries:
  - `sum by (route) (rate(http_requests_total{job="task-api"}[1m]))`
  - `histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[1m])))`
- **Grafana** (<http://localhost:3001>): anonymous users can view read-only. To edit, sign in with `GF_SECURITY_ADMIN_USER` / `GF_SECURITY_ADMIN_PASSWORD` from `.env` (defaults to `admin` / `admin` if there is no `.env`).
  - Dashboard **"ESOF401 Task API — Burak Küçük (20232022872)"** (folder *ESOF401*): API up status, active tasks, request rate, 5xx rate, request rate by route and status, 4xx/5xx error rate, latency (avg and p95), active tasks and up over time, log volume by level, and recent error/warning logs from Loki.
  - **Alert rules** (*Alerting → Alert rules*, folder ESOF401):
    - **High 5xx Error Rate**: `sum(rate(http_requests_total{status_code=~"5.."}[1m])) > 0.05` for 1 minute.
    - **Task API Down**: `up{job="task-api"} < 1` for 1 minute.

**Demo: trigger the alert.** The rule changes Normal → Pending → Firing within about 1.5 minutes:

```bash
for i in $(seq 90); do curl -s -o /dev/null http://localhost:3000/api/demo/error; sleep 1; done
```

To trigger **Task API Down**, run `docker compose stop task-api` and wait about a minute. Bring it back with `docker compose start task-api`.

## Logging: Loki and Alloy

Alloy reads container logs through the read-only Docker socket. It only collects containers labelled `logging=alloy` (the API). It parses each JSON line, uses the app's own `timestamp`, and attaches:

- **Index labels** (low cardinality): `service="task-api"`, `level` (`info` | `warn` | `error`), `container`
- **Structured metadata** (searchable, not indexed): `studentId`, `app`

In Grafana, go to **Explore → Loki** and try:

| Query | Shows |
|---|---|
| `{service="task-api"}` | all API logs |
| `{service="task-api", level="error"}` | only errors (HTTP 500) |
| `{service="task-api", level="warn"}` | 4xx, validation failures, slow requests |
| `{service="task-api", level="info"}` | normal traffic |
| `{service="task-api"} \| studentId="20232022872"` | filter on structured metadata |
| `{service="task-api"} \| json \| statusCode >= 400` | parse JSON fields at query time |
| `{service="task-api"} \| json \| durationMs > 500` | slow requests |
| `sum by (level) (count_over_time({service="task-api"}[1m]))` | log volume per level |

The same query from the command line:

```bash
curl -G -s http://localhost:3100/loki/api/v1/query_range \
  --data-urlencode 'query={service="task-api", level="error"}' --data-urlencode 'since=15m'
```

## Security and secrets

- **No secrets in Git.** `.env` is git-ignored, and only `.env.example`, which holds placeholders, is committed. The Grafana admin user and password come from environment variables (`GF_SECURITY_ADMIN_USER`, `GF_SECURITY_ADMIN_PASSWORD`). The compose fallback `admin`/`admin` is for local demos only and must be changed for any shared deployment.
- **CI uses the built-in `GITHUB_TOKEN`**, which is short-lived and scoped to this repository. There are no personal access tokens, and permissions are reduced to `contents: read` and `packages: write`. PRs cannot push images.
- **Container hardening:** the image runs as the unprivileged `node` user, contains production dependencies only (`npm ci --omit=dev`), and `.dockerignore` keeps `.env`, `.git` and tests out of the build context.
- **Log hygiene:** request bodies and headers are never logged. pino `redact` also censors `password`, `token` and `authorization` fields if they are ever passed to the logger.
- **Least privilege for Alloy:** the Docker socket is mounted **read-only**. Note that read access to the socket is still powerful, which is acceptable for a local demo. In production, prefer reading log files or a socket proxy.
- **Resource limits:** every container has a `mem_limit`. The whole stack uses about 0.9 GB of RAM, which fits easily on an 8 GB machine.
