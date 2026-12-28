#!/usr/bin/env bash
# Replay test/fixtures through the real log receivers + processors (test/logs-overlay.yaml swaps
# the PostHog exporter for a file) and assert the privacy and parsing rules. Needs docker and jq.
set -euo pipefail

dir="$(cd "$(dirname "$0")/.." && pwd)"
version="${OTELCOL_VERSION:-$(sed -n 's/^ARG OTELCOL_VERSION=//p' "$dir/Dockerfile")}"
image="otel/opentelemetry-collector-contrib:${version}"
out="$(mktemp -d)"
trap 'docker rm -f ccxt-otelcol-logtest >/dev/null 2>&1 || true; rm -rf "$out"' EXIT
chmod 777 "$out"

docker run -d --name ccxt-otelcol-logtest --user 0:0 --tmpfs /hostfs \
    -e POSTHOG_PROJECT_TOKEN=phc_test -e POSTGRES_MONITOR_PASSWORD=test \
    -v "$dir/otelcol/config.yaml:/etc/otelcol/config.yaml:ro" \
    -v "$dir/test/logs-overlay.yaml:/etc/otelcol/overlay.yaml:ro" \
    -v "$dir/test/fixtures/nginx:/var/log/nginx:ro" \
    -v "$dir/test/fixtures/docker:/var/lib/docker/containers:ro" \
    -v "$dir/test/fixtures/services:/hostfs/var/log:ro" \
    -v "$out:/out" \
    "$image" --config=/etc/otelcol/config.yaml --config=/etc/otelcol/overlay.yaml >/dev/null

# batch flushes after 10s
for _ in $(seq 1 30); do
    [ -s "$out/logs.json" ] && [ "$(wc -l < "$out/logs.json")" -ge 1 ] && sleep 2 && break
    sleep 1
done
docker logs ccxt-otelcol-logtest 2>&1 | grep -iE 'error|warn' || true

records="$out/records.json"
jq -c '.resourceLogs[]? | .resource.attributes as $r | .scopeLogs[].logRecords[] |
    { service: ([$r[]? | select(.key=="service.name") | .value.stringValue][0]),
      sev: .severityText, body: .body.stringValue,
      attrs: ([.attributes[]? | {(.key): (.value | to_entries[0].value)}] | add) }' \
    "$out/logs.json" > "$records"
cat "$records"

fail=0
check() { # description, jq filter over the records file that must yield true
    if jq -s -e "$2" "$records" >/dev/null; then echo "PASS  $1"; else echo "FAIL  $1"; fail=1; fi
}
raw="$(cat "$out/logs.json")"
nope() { # description, fixed string that must not appear anywhere in the export
    if grep -qF -- "$2" <<<"$raw"; then echo "FAIL  $1 ($2 leaked)"; fail=1; else echo "PASS  $1"; fi
}

nope "no IPv4 client address"           "203.0.113.7"
nope "no IPv4 in pino attributes"       "203.0.113.50"
nope "no IPv6 client address"           "2001:db8:85a3"
nope "no IPv6 in nginx error log"       "2a01:4f8:c0c"
nope "no X-Forwarded-For value"         "198.51.100.23"
nope "no query-string token"            "SECRET123"
nope "no referer query string"          "apiKey=LEAK"
nope "no API key in url"                "sk-or-v1-abcdefghijklmnop"
nope "no bearer token"                  "abc.def"
nope "no remote user"                   "alice"
nope "no query string in error log"     "session=abcdef"
check "nginx access parsed"             'any(.[]; .service=="nginx" and .body=="GET /docs/manual 200")'
check "nginx 5xx is ERROR"              'any(.[]; .body=="POST /mcp 502" and .sev=="ERROR")'
check "nginx 429 is WARN, host+rt kept" 'any(.[]; .sev=="WARN" and .attrs["server.address"]=="docs.ccxt.com" and .attrs["http.server.request.duration"]==0.004)'
check "static assets dropped"           'all(.[]; (.body // "") | test("_next/static") | not)'
check "uptime probes dropped"           'all(.[]; (.body // "") | test("/router/api/health") | not)'
check "nginx error parsed"              'any(.[]; .service=="nginx" and .sev=="ERROR" and (.body | startswith("connect() failed")))'
check "nginx notice kept as INFO"       'any(.[]; .sev=="INFO" and .body=="signal process started")'
check "mcp service name + WARN"         'any(.[]; .service=="ccxt-mcp-hosted" and .sev=="WARN")'
check "pino msg + ERROR + service"      'any(.[]; .service=="ccxt-docs" and .sev=="ERROR" and .body=="request failed")'
check "debug lines dropped"             'all(.[]; (.body // "") | test("debug") | not)'
check "untagged container -> docker"    'any(.[]; .service=="docker" and (.body | test("autoheal")))'
nope "no IP in service file attributes"  "203.0.113.80"
nope "no IP in service file error"       "198.51.100.44"
nope "no IP in ai proxy line"            "203.0.113.90"
nope "no query string in service url"   "s3cr3t"
check "router file -> service.name"     'any(.[]; .service=="order-router-web" and .body=="incoming request" and .sev=="INFO")'
check "router error is ERROR"           'any(.[]; .service=="order-router-web" and .sev=="ERROR" and .body=="route failed")'
check "ai proxy kind becomes body"      'any(.[]; .service=="ccxt-ai-proxy" and .body=="ai_proxy")'
for n in 1 2 3 4 5 6 7 8 9; do
    nope "credential-like key $n dropped"  "PROBEK$n"
done
check "token counts are not credentials" 'any(.[]; .body=="credential probe" and .attrs.prompt_tokens==12 and .attrs.tokens_in==7)'
grep -qF '"deployment.environment"' <<<"$raw" && echo "PASS  deployment.environment present" || { echo "FAIL  deployment.environment missing"; fail=1; }

exit "$fail"
