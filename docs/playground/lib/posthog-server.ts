// Server-side PostHog (posthog-node): product events, exceptions and warn/error logs from
// the playground server. Off unless the build set NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN, and off
// in a container started with POSTHOG_DISABLED=1 (the deploy's canary, so its smoke runs
// don't count as usage).
//
// Privacy, the same bar as the hosted MCP server: events carry no IP address, no API keys or
// other secrets, no user code and no prompt text. Every event is personless
// ($process_person_profile: false, no distinct id), and GeoIP is off (posthog-node default).
// Requests leave through the egress proxy like every other outbound call; the deploy adds
// the PostHog host to its allowlist only when analytics is on.
import type { EventMessage, PostHog } from "posthog-node";
import { analyticsEnabled, POSTHOG_HOST, POSTHOG_TOKEN } from "./analytics";

export const serverAnalyticsEnabled =
  analyticsEnabled && process.env.POSTHOG_DISABLED !== "1" && process.env.NEXT_RUNTIME !== "edge";

type Properties = Record<string, string | number | boolean | null | string[] | undefined>;

// Exceptions leave with their class and stack frames only. posthog-node sends `error.message`
// as $exception_list[].value, and a message can quote file paths, upstream response text or
// request input, so it is replaced by the class name here, for explicit captures and for
// autocaptured uncaught exceptions alike.
function stripExceptionMessages(event: EventMessage): EventMessage {
  if (event.event !== "$exception" || !event.properties) return event;
  const properties: Record<string, unknown> = { ...event.properties };
  if (Array.isArray(properties.$exception_list)) {
    properties.$exception_list = properties.$exception_list.map((entry: Record<string, unknown>) => ({
      ...entry,
      value: typeof entry?.type === "string" ? entry.type : "Error",
    }));
  }
  delete properties.$exception_message;
  return { ...event, properties };
}

// one client per process, also across dev hot reloads
declare global {
  // eslint-disable-next-line no-var
  var __ccxtPosthogServer: Promise<PostHog | null> | undefined;
}

function client(): Promise<PostHog | null> {
  if (!serverAnalyticsEnabled) return Promise.resolve(null);
  globalThis.__ccxtPosthogServer ??= import("posthog-node")
    .then(
      ({ PostHog }) =>
        new PostHog(POSTHOG_TOKEN, {
          host: POSTHOG_HOST,
          flushAt: 20,
          flushInterval: 5000,
          // uncaught exceptions and unhandled rejections in the server process
          enableExceptionAutocapture: true,
          beforeSend: stripExceptionMessages,
          // PostHog Logs (OTLP records, no OpenTelemetry packages): service.name for the Logs UI
          logs: { serviceName: "ccxt-playground", environment: process.env.NODE_ENV ?? "production" },
        }),
    )
    .catch(() => null);
  return globalThis.__ccxtPosthogServer;
}

const PERSONLESS = { $process_person_profile: false } as const;

export function captureServerEvent(event: string, properties: Properties = {}): void {
  void client().then((c) => c?.capture({ event, properties: { ...properties, ...PERSONLESS } }));
}

export function captureServerException(error: unknown, properties: Properties = {}): void {
  void client().then((c) => c?.captureException(error, { properties: { ...properties, ...PERSONLESS } }));
}

// Warn and error level only: info-level detail stays in the local JSONL log (lib/log.ts).
export function serverLog(level: "warn" | "error", message: string, attributes: Record<string, string | number | boolean> = {}): void {
  void client().then((c) => c?.logger[level](message, attributes));
}
