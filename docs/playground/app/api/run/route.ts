import { NextResponse } from "next/server";
import { isLanguageId, isRunnable } from "@/lib/languages";
import { runCode } from "@/lib/runners";
import { clientIp, logEvent, truncate } from "@/lib/log";
import { captureServerEvent, captureServerException, serverAnalyticsEnabled, serverLog } from "@/lib/posthog-server";
import { classifyRun, describeRun } from "@/lib/run-telemetry";
import type { RunResult } from "@/lib/runners";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_CODE_BYTES = 64 * 1024;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const { language, code } = (body ?? {}) as { language?: string; code?: string };

  if (typeof language !== "string" || !isLanguageId(language)) {
    return NextResponse.json({ error: "unsupported or missing language" }, { status: 400 });
  }
  if (!isRunnable(language)) {
    return NextResponse.json(
      { error: `${language} runs locally, not in the browser playground — see the install command.` },
      { status: 400 },
    );
  }
  if (typeof code !== "string" || code.length === 0) {
    return NextResponse.json({ error: "missing code" }, { status: 400 });
  }
  if (Buffer.byteLength(code, "utf8") > MAX_CODE_BYTES) {
    return NextResponse.json({ error: "code too large" }, { status: 413 });
  }

  // Stream output as NDJSON so the client renders stdout/stderr live (one JSON
  // object per line): {type:"chunk",stream,data} repeated, then a terminal
  // {type:"end",...} (or {type:"error",message}). Errors during validation above
  // still return plain JSON with a non-2xx status; once we start streaming the
  // status is already 200, so failures surface as an "error" event.
  const ip = clientIp(request);
  const ua = request.headers.get("user-agent") ?? "";
  const codeBytes = Buffer.byteLength(code, "utf8");
  const lang = language;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) =>
        controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      try {
        const result = await runCode(lang, code, (s, data) =>
          send({ type: "chunk", stream: s, data }),
        );
        send({
          type: "end",
          exitCode: result.exitCode,
          durationMs: result.durationMs,
          timedOut: result.timedOut,
          truncated: result.truncated,
        });
        logEvent({
          kind: "run", ip, ua, language: lang, codeBytes, code: truncate(code),
          durationMs: result.durationMs, exitCode: result.exitCode,
          timedOut: result.timedOut, truncated: result.truncated,
        });
        reportRun(lang, code, codeBytes, result);
      } catch (err) {
        const message = err instanceof Error ? err.message : "unknown error";
        send({ type: "error", message: `execution failed: ${message}` });
        logEvent({ kind: "run", ip, language: lang, code: truncate(code), error: message });
        reportRunFailure(lang, err);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no", // ask nginx not to buffer the stream
    },
  });
}

// PostHog product event for a finished run (lib/posthog-server.ts): the language, the ccxt
// exchange ids and unified method names the snippet uses, how it ended and how long it took.
// Never the code, its output, the IP or the user agent.
function reportRun(language: string, code: string, codeBytes: number, result: RunResult): void {
  if (!serverAnalyticsEnabled) return;
  void Promise.all([describeRun(code), classifyRun(result)])
    .then(([described, { outcome, errorClass }]) => {
      captureServerEvent("playground_code_run", {
        language,
        exchange: described.exchange,
        exchanges: described.exchanges,
        method: described.method,
        methods: described.methods,
        outcome,
        error_class: errorClass,
        exit_code: result.exitCode,
        duration_ms: result.durationMs,
        timed_out: result.timedOut,
        output_truncated: result.truncated,
        code_bytes: codeBytes,
      });
    })
    .catch((err) => captureServerException(err, { source: "run_telemetry" }));
}

// The runner itself threw (not the user's code): an operational error for Error tracking and
// Logs, plus the run event so these failures show up next to the ordinary runs.
function reportRunFailure(language: string, err: unknown): void {
  if (!serverAnalyticsEnabled) return;
  const errorClass = err instanceof Error ? err.name : "unknown";
  captureServerException(err, { source: "run_route", language });
  serverLog("error", "code run failed in the runner", { language, error_class: errorClass });
  captureServerEvent("playground_code_run", { language, outcome: "runner_error", error_class: errorClass });
}
