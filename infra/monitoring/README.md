# Docs server monitoring (OpenTelemetry Collector → PostHog)

One OpenTelemetry Collector on the docs server (the Ubuntu VM behind docs.ccxt.com, ccxt.com,
mcp.ccxt.com and docs.ccxt.com/router) ships its infrastructure metrics and logs to PostHog
Logs and Metrics over OTLP/HTTP.

| Source | Receiver | Signal | `service.name` |
|---|---|---|---|
| CPU, memory, load, disk, filesystems, network, paging, process counts | `hostmetrics` | metrics | (host) |
| Every Docker container: CPU, memory, network, block I/O, restarts, uptime | `docker_stats` | metrics | (container.name) |
| router-postgres on 127.0.0.1:5433 | `postgresql` | metrics | (postgresql.database.name) |
| nginx connections and requests (stub_status) | `nginx` | metrics | |
| Uptime and TLS expiry of docs.ccxt.com, ccxt.com, mcp.ccxt.com/mcp, /router/api/health, /router/health | `http_check` | metrics | |
| Order router API (127.0.0.1:8080/metrics) and ingest (127.0.0.1:9109/metrics), prom-client | `prometheus/router` | metrics | |
| The collector's own pipeline health | `prometheus/self` | metrics | |
| nginx access and error logs | `file_log/nginx_*` | logs | `nginx` |
| `order-router`, `order-router-web`, `order-router-ingest`, `ccxt-ai-proxy` | `file_log/services` (`/var/log/<unit>.log`, where the units send their output) and `journald/units` (systemd's own messages about them) | logs | the file or unit name |
| Docker container stdout and stderr | `file_log/docker` | logs | `ccxt-docs`, `ccxt-mcp-hosted`, `ccxt-playground`, `router-postgres`, … |
| Anything on the box that speaks OTLP (127.0.0.1:4317/4318) | `otlp` | logs, metrics, traces | the sender's |

Every signal carries `host.name` (the VM's hostname) and `deployment.environment=production`.

## Why it lives here

The repo has no infra directory. The docs and playground deploys live inline in
`.github/workflows/docs-fumadocs.yml` and `deploy-playground.yml`, and they keep box-local
secrets in root-only env files (`/root/ccxt-docs.env`, `/root/ccxt-playground.env`). The hosted
MCP server's deploy is not in this repo, and the order router has its own repository. The
collector watches all of them, so it does not belong to any one of those deploys. It gets its own
top-level `infra/monitoring/` directory and follows the same conventions: a root-only env file at
`/root/ccxt-otelcol.env`, Docker logs capped with `max-size`, `nginx -t` before every reload.
There is no CI deploy. You install it once by hand, following the steps below.

The collector never mounts the Docker socket. A second container, `docker-socket-proxy`
(Tecnativa's HAProxy filter), holds it and serves GET/HEAD on containers, events, ping and
version only; everything else gets 403. That is all `docker_stats` needs. The proxy listens on a
unix socket (`/run/dockerproxy/docker.sock`, root:root 0660) in the `docker-proxy-sock` volume,
which only the collector mounts. It has no TCP port: `CONTAINERS=1` opens every GET under
`/containers`, including each container's environment, logs and files, so a port, even on
loopback, would give that to every process on the host.
Container logs are read from their files, not through the API.

```
infra/monitoring/
├── compose.yaml                  # the collector service (host network, read-only mounts)
├── Dockerfile                    # pinned otelcol-contrib binary + journalctl (debian:trixie-slim)
├── otelcol/config.yaml           # receivers, processors, exporters, pipelines
├── otelcol.env.example           # -> /root/ccxt-otelcol.env (token, postgres password, knobs)
├── nginx/otelcol-stub-status.conf    # loopback-only stub_status server (127.0.0.1:18080)
├── nginx/otelcol-log-format.conf     # OPTIONAL access-log format with latency + vhost
├── postgres/monitoring-role.sql  # read-only pg_monitor role for router-postgres
├── scripts/validate.sh           # `otelcol-contrib validate` + `docker compose config`
├── scripts/test-logs.sh          # replays test/fixtures through the real log pipeline, checks privacy
└── test/                         # fixtures + the overlay config used by test-logs.sh
```

The collector is pinned to **otelcol-contrib 0.150.1** (April 2026). The `Dockerfile` copies that
release's static binary onto `debian:trixie-slim`, because the stock image is distroless and has
no `journalctl`, which the journald receiver needs.

## Install

All commands run as root on the docs server unless stated otherwise.

### 1. PostHog: turn on Metrics and get the token

1. In the PostHog project (EU cloud), open **Metrics** and click **Enable metrics** in the
   onboarding view. This turns Metrics on for the whole project. It is an open alpha: data is kept
   for 30 days, and the endpoint may change before general availability. Logs needs no switch.
2. Copy the **project token** (`phc_…`) from **Project settings**. Do not use a personal API key
   (`phx_…`), which the ingest endpoint rejects with a 401.

### 2. Check out the config

```bash
git clone --depth 1 --filter=blob:none --sparse https://github.com/ccxt/ccxt /opt/ccxt-monitoring
cd /opt/ccxt-monitoring && git sparse-checkout set infra/monitoring
cd /opt/ccxt-monitoring/infra/monitoring
```

Run `git pull` in `/opt/ccxt-monitoring` to update later.

### 3. Env file (secrets stay on the box)

```bash
install -m 600 -o root -g root otelcol.env.example /root/ccxt-otelcol.env
$EDITOR /root/ccxt-otelcol.env      # POSTHOG_PROJECT_TOKEN, POSTGRES_MONITOR_PASSWORD
```

Pre-flight checks that decide some of the values in that file:

```bash
docker version --format '{{.Server.APIVersion}}'   # DOCKER_API_VERSION must be <= this (default 1.44)
ss -ltnp | grep -E ':(18080|13133|8888|4317|4318)\b' # must print nothing (ports the collector/stub_status use)
ls -d /var/log/journal                              # persistent journal must exist (see Troubleshooting)
docker compose version                              # >= 2.24 (env_file `required:` syntax)
nginx -V 2>&1 | grep -o with-http_stub_status_module
```

### 4. Postgres monitoring role

This creates `otel_monitor`, a `pg_monitor` member with `default_transaction_read_only`. It can
read the `pg_stat_*` views but no table contents. psql prompts for the password, so it never ends
up in shell history.

```bash
docker cp postgres/monitoring-role.sql router-postgres:/tmp/monitoring-role.sql
docker exec -it router-postgres psql -U router -f /tmp/monitoring-role.sql
docker exec router-postgres rm /tmp/monitoring-role.sql
```

The superuser is the `POSTGRES_USER` of the container (`router` on the docs box); check it with
`docker inspect router-postgres`. Put the same password in `POSTGRES_MONITOR_PASSWORD`. To test
the login:
`docker exec -it router-postgres psql "host=127.0.0.1 user=otel_monitor dbname=postgres" -c 'select 1'`.

### 5. Docker container names in logs (one daemon change)

Docker's `json-file` log lines contain only the container's message, not its name. The collector
gets the name from the per-line `attrs.tag`, which the daemon writes only if you ask it to. Merge
this into `/etc/docker/daemon.json` and keep the keys that are already there:

```bash
cp -a /etc/docker/daemon.json /etc/docker/daemon.json.bak 2>/dev/null || echo '{}' > /etc/docker/daemon.json
jq '."log-opts" = ((."log-opts" // {}) + {"tag": "{{.Name}}"})' /etc/docker/daemon.json > /tmp/daemon.json \
  && mv /tmp/daemon.json /etc/docker/daemon.json && cat /etc/docker/daemon.json
docker info --format 'live-restore: {{.LiveRestoreEnabled}}'
systemctl restart docker
```

- Restarting dockerd **restarts every container** (docs, MCP, playground, router-postgres)
  unless `live-restore` is `true`. Do it in a quiet moment.
- The tag only applies to containers **created after** the restart. The next deploy of each
  service recreates its container. For containers that are never redeployed (autoheal,
  router-postgres), recreate them when convenient.
- The deploy scripts' `--log-opt max-size=… max-file=…` options are merged with the daemon
  default, so they keep working.
- Until a container has the tag, its logs still arrive, with `container.id` and
  `service.name=docker`.

Blue/green names are normalised: `ccxt-docs-3005` and `ccxt-docs-3006` become `ccxt-docs`, and
`ccxt-mcp-8098-hosted-1` becomes `ccxt-mcp-hosted`. You can skip this step entirely; the only cost
is unnamed container logs.

### 6. nginx stub_status (and, optionally, a richer access-log format)

```bash
cp nginx/otelcol-stub-status.conf /etc/nginx/conf.d/
nginx -t && systemctl reload nginx          # nginx -t first: this nginx fronts every site
curl -s http://127.0.0.1:18080/nginx_status # "Active connections: …"
```

Optional: `nginx/otelcol-log-format.conf` defines `combined_otel`, which is `combined` plus
`rt=$request_time host=$host`. It gives per-site breakdowns (`server.address`) and latency
(`http.server.request.duration`) in PostHog. The comments in that file say how to switch an
`access_log` to it.

### 7. Validate, then start

```bash
scripts/validate.sh        # otelcol-contrib validate + docker compose config
scripts/test-logs.sh       # privacy/parsing regression test on the fixtures (needs jq)
docker compose up -d --build
```

## Verify

On the box:

```bash
docker ps --filter name=ccxt-otelcol --format '{{.Names}} {{.Status}}'  # "(healthy)" after ~30s
docker logs --since 5m ccxt-otelcol 2>&1 | grep -E '\b(warn|error)\b'
curl -s http://127.0.0.1:8888/metrics | grep -E 'otelcol_exporter_(sent|send_failed)_(log_records|metric_points)'
```

`sent_*` should grow and `send_failed_*` should stay at 0. Some messages are expected:

| Message | Meaning |
|---|---|
| `Feature gate receiver.postgresql.separateSchemaAttr is not enabled` | Harmless. |
| `Failed to scrape Prometheus endpoint` | The router is not listening on `ROUTER_METRICS_TARGET`/`INGEST_METRICS_TARGET`. |
| `401` from the exporter | The token is wrong, or is a `phx_` key. |

In PostHog, after 1–2 minutes:

- **Logs**: filter `service.name` = `nginx`, `order-router`, `order-router-ingest`,
  `ccxt-ai-proxy`, `ccxt-mcp-hosted` or `ccxt-docs`. Each one should appear. nginx access lines
  read like `GET /docs/manual 200` and carry `http.response.status_code`, `url.path` and
  `user_agent.original`. Check that no line has a client IP or a `?query`.
- **Metrics → Viewer**: `system.filesystem.utilization` (by `mountpoint`),
  `system.memory.utilization`, `system.cpu.load_average.5m`, `container.memory.percent` (by
  `container.name`), `container.restarts`, `postgresql.backends`, `nginx.connections_current`,
  `httpcheck.status` (by `http.url`, `http.status_class`), `httpcheck.tls.cert_remaining`, and the
  router's own `order_router_*` series plus `up` (by `job`).

## Privacy

Most sites' access logs contain client IPs, and query strings can carry tokens.

- **nginx access logs.** The receiver parses each line and drops `$remote_addr` and
  `$remote_user` before any processor sees them. It keeps only the path of the request target and
  of the referer, so `?query` and `#fragment` never leave the box. The trailing
  `$http_x_forwarded_for` field of nginx.org's `main` format is discarded.
- **Log format.** The receiver assumes nginx `combined`, or `main` (`combined` plus a trailing
  quoted field), or the optional `combined_otel`. A line in any other format, for example a TLS
  handshake sent to port 80, is shipped unparsed, but only after the scrubber below has run on it.
- **Every log from every source** goes through `transform/scrub` last, after `filter/logs` and
  just before `batch`. It replaces IPv4 addresses and IPv6 addresses (full or `::`-compressed)
  with `<ip>`, `?key=value…` with `?<redacted>`, `Bearer …` tokens, and `phc_`/`phx_`/`sk-…` keys.
  It also deletes attributes named like `remoteAddress`, `client_ip`, `x-forwarded-for`,
  `authorization`, `cookie`, `password`, `secret` or `token`. This covers pino's `req` objects
  from the router, the AI proxy and containers.
- **Why IPs are dropped, not hashed.** An unsalted hash of an IPv4 address is reversible by brute
  force (2³² candidates), so hashing would not protect them.
- **Regression test.** `scripts/test-logs.sh` checks all of the above against `test/fixtures`.
  Run it after any change to `otelcol/config.yaml`.

Volume is capped by `filter/logs`, which drops three kinds of logs:

- anything below INFO: journald priority `debug`, pino levels 10 and 20, and `[ccxt-mcp] [debug]`;
- the collector's own uptime probes (user agent `ccxt-otelcol-httpcheck`);
- successful (status below 400) requests for static assets (`/_next/static/`, `/router/static/`,
  `*.js`, `*.css`, images and fonts).

To ship only nginx errors, add this condition to `filter/logs`:
`log.attributes["log.source"] == "nginx.access" and log.attributes["http.response.status_code"] < 400`

## Suggested PostHog alerts and dashboard

Create these by hand in PostHog. Metric names are as the collector emits them, and thresholds are
starting points. Counters (`container.restarts`, `system.network.io`, `nginx.requests`) are
cumulative, so chart and alert on their increase or rate, not on the raw value.

1. **Disk almost full.** In Metrics → Viewer, chart `system.filesystem.utilization`, filtered to
   `mountpoint` = `/` (and any data mount), max by `mountpoint`. Add an alert at **> 0.85** for
   10 min, and a second one at > 0.95. Docker images and the playground are what fill this disk.
2. **Memory pressure.** Alert when `system.memory.utilization` with `state` = `used` is
   **> 0.90** for 10 min. Add `container.memory.percent` by `container.name` at > 90 for 10 min:
   the playground runs with a 12 GB cap.
3. **Container restarts.** Alert when the increase of `container.restarts` by `container.name`
   over 15 min is **> 0**. autoheal restarts count. A redeploy creates a new container and so a
   new series, not an increase.
4. **Postgres connections.** Alert when `postgresql.backends` (summed over databases) exceeds
   **80% of `postgresql.connection.max`** for 5 min. Also alert on `postgresql.deadlocks` increasing.
5. **Site down.** Chart `httpcheck.status` with `http.status_class` = `2xx`, by `http.url`. Alert
   when it is **< 1 for 3 consecutive checks** (3 min). Add an alert on `httpcheck.error` existing
   for any `http.url`.
   - `mcp.ccxt.com/mcp` gets a JSON-RPC `ping`, so 200 means the MCP app answered. A 502 or 504
     means the live blue/green container is down.
   - `docs.ccxt.com/router/api/health` is the router API. `/router/health` is the router web
     console.
6. **TLS certificate expiry.** Alert when `httpcheck.tls.cert_remaining` (seconds) is
   **< 1209600 (14 days)** for any `http.url`. certbot normally renews at 30 days.
7. **Order router.** Alert when `up` is 0 for `job` = `order-router` or `order-router-ingest`
   for 2 min. An ingest outage is silent: requests are served but never billed.
8. **Collector itself.** Alert when any `otelcol_exporter_send_failed_*` series increases over
   15 min, or when `system.cpu.load_average.5m` (which arrives every minute) is absent for 10 min.
   Either one means the pipeline is broken.
9. **Error logs** (if your PostHog plan has log alerts). Alert on the count of logs with
   `severity_text` = `ERROR` per `service.name` > N in 5 min. Pick N after a week of baseline.

**Dashboard "Docs server"**:

- Row 1, the box: CPU (`system.cpu.utilization`, sum of `state` != `idle`), load 1m/5m,
  `system.memory.utilization` (used), `system.filesystem.utilization` (`/`), network rx/tx rate.
- Row 2, the sites: `httpcheck.status` 2xx per URL, `httpcheck.duration` per URL,
  `httpcheck.tls.cert_remaining` (days), and nginx requests/s and active connections.
- Row 3, containers: `container.cpu.utilization` and `container.memory.percent` by
  `container.name`, and the increase of `container.restarts`.
- Row 4, data: `postgresql.backends`, `postgresql.db_size`, commits/rollbacks rate, and the
  router's `order_router_*` series.
- Row 5, logs: error-log count by `service.name`, and nginx 5xx count by `server.address`
  (needs the optional log format).

## Disable or remove

```bash
cd /opt/ccxt-monitoring/infra/monitoring
docker compose stop                 # pause shipping; `docker compose start` resumes where it left off
docker compose down                 # remove the container (keeps file offsets/queue volume)
docker compose down -v              # ...and the volume
rm /etc/nginx/conf.d/otelcol-stub-status.conf && nginx -t && systemctl reload nginx
docker exec -it router-postgres psql -U router -c 'DROP ROLE otel_monitor;'
rm /root/ccxt-otelcol.env
```

To drop a single source, remove its receiver from the matching pipeline under `service.pipelines`
in `otelcol/config.yaml`, then `docker compose up -d`. For example, delete `prometheus/router`
to stop scraping the router. The Docker log tag in `daemon.json` is harmless to leave in place.

## Upgrade

1. Bump `OTELCOL_VERSION` in both `Dockerfile` and `compose.yaml`.
2. Run `scripts/validate.sh && scripts/test-logs.sh`. Component renames show up here: by 0.150,
   `filelog`, `httpcheck` and `otlphttp` had become `file_log`, `http_check` and `otlp_http`.
3. Run `docker compose up -d --build`.

## Troubleshooting

- **`journalctl … No journal boot entry found` / no unit logs.** The box has no persistent
  journal. Run `mkdir -p /var/log/journal && systemd-tmpfiles --create --prefix /var/log/journal
  && systemctl restart systemd-journald`, or set `Storage=persistent` in `journald.conf`.
- **A unit's logs are missing.** Units that set `StandardOutput=append:/var/log/<unit>.log` (all four on the docs box) are read from that file by `file_log/services`; the others from the journal, listed in `journald/units`. Both lists are in `otelcol/config.yaml`.
  Check the exact names with `systemctl list-units 'order-router*' 'ccxt-*'`.
- **`docker_stats` errors with `client version … is too new/old`.** Set `DOCKER_API_VERSION` to
  the daemon's API version.
- **`docker_stats` gets 403, `connection refused` or `no such file` on
  `/run/dockerproxy/docker.sock`.** Check that `ccxt-otelcol-docker-proxy` is up
  (`docker compose ps`) and that both services mount the `docker-proxy-sock` volume. A 403 means the receiver asked for an API section the proxy keeps closed: open it
  in compose.yaml with the proxy's matching variable, read-only (`POST` stays 0).
- **postgres `password authentication failed`.** The password in the env file and in the role
  differ. Collector connections come from the Docker bridge gateway, so `pg_hba.conf` must allow
  `host all all all scram-sha-256` (the postgres image default).
- **`nginx` scrape refused.** The stub_status server is not loaded (step 6), or the port in
  `NGINX_STATUS_URL` differs from the one in the conf file.
- **Metrics look odd in PostHog** (counters only ever rise). That is cumulative temporality. If
  PostHog's alpha later wants deltas, add a `cumulativetodelta` processor to the metrics pipeline.
- **MCP blue/green readiness.** `/readyz` and `/healthz` are not public: nginx sends everything
  but `/mcp` on mcp.ccxt.com to the docs. On loopback they sit on whichever of 8098/8099 is live,
  so the uptime check uses the public `/mcp` ping instead.
