# The stock otel/opentelemetry-collector-contrib image is distroless: it has no journalctl, which
# the journald receiver shells out to. This copies the (static) collector binary from the pinned
# upstream image onto a slim Debian that has journalctl, and bash for the compose healthcheck.
# Debian trixie's journalctl (systemd 257) reads journals written by Ubuntu 22.04/24.04.
#
# Bump OTELCOL_VERSION here AND in compose.yaml together, then run scripts/validate.sh.
ARG OTELCOL_VERSION=0.150.1

FROM otel/opentelemetry-collector-contrib:${OTELCOL_VERSION} AS otelcol

FROM debian:trixie-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends systemd ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=otelcol /otelcol-contrib /otelcol-contrib
ENTRYPOINT ["/otelcol-contrib"]
CMD ["--config=/etc/otelcol/config.yaml"]
