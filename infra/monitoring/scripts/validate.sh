#!/usr/bin/env bash
# Validate otelcol/config.yaml with the pinned collector image (no secrets needed: dummy values),
# and the compose file with docker compose. Run from anywhere; needs docker.
set -euo pipefail

dir="$(cd "$(dirname "$0")/.." && pwd)"
version="${OTELCOL_VERSION:-$(sed -n 's/^ARG OTELCOL_VERSION=//p' "$dir/Dockerfile")}"
image="otel/opentelemetry-collector-contrib:${version}"

echo "== otelcol-contrib ${version}: validate otelcol/config.yaml"
# --tmpfs /hostfs: validate checks that hostmetrics' root_path exists.
docker run --rm --tmpfs /hostfs \
    -e POSTHOG_PROJECT_TOKEN=phc_validate \
    -e POSTGRES_MONITOR_PASSWORD=validate \
    -v "$dir/otelcol/config.yaml:/etc/otelcol/config.yaml:ro" \
    "$image" validate --config=/etc/otelcol/config.yaml

echo "== docker compose config"
OTELCOL_ENV_FILE="$dir/otelcol.env.example" docker compose -f "$dir/compose.yaml" config --quiet

echo "OK"
