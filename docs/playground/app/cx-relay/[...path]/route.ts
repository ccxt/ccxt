// Same-origin relay for the browser's PostHog requests (posthog-js api_host = <base>/cx-relay),
// so ad blockers that drop *.posthog.com still let analytics through.
//
// The docs site does this with a next.config.mjs rewrite, but Next forwards external rewrites
// with a direct socket that ignores HTTP(S)_PROXY. This container is egress-locked (no route
// out except the squid proxy), so the relay is a route handler instead: its fetch() goes
// through the env-aware dispatcher that instrumentation.ts installs, and squid allows the
// PostHog hosts only when the deploy enables analytics (proxy/generate-allowlist.mjs).
//
// It forwards only to the two fixed PostHog hosts, only plain path segments, and only the
// headers PostHog needs: never cookies. The client IP is passed on as X-Forwarded-For, as a
// direct request or the docs site's rewrite would; PostHog uses it for GeoIP and the
// cookieless visitor hash. Enable "Discard client IP data" in the PostHog project so it is
// not stored.
import { analyticsEnabled, POSTHOG_ASSETS_HOST, POSTHOG_HOST } from "@/lib/analytics";
import { clientIp } from "@/lib/log";
import { serverLog } from "@/lib/posthog-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1024 * 1024; // events and exceptions only, no session recordings
const SEGMENT = /^[A-Za-z0-9._~-]+$/;
const FORWARD_HEADERS = ["content-type", "content-encoding", "user-agent", "accept", "accept-encoding"];

async function relay(request: Request, params: Promise<{ path: string[] }>): Promise<Response> {
  if (!analyticsEnabled) return new Response(null, { status: 404 });
  const { path } = await params;
  if (!Array.isArray(path) || path.length === 0 || path.length > 8 || path.some((s) => !SEGMENT.test(s) || s === "." || s === "..")) {
    return new Response(null, { status: 400 });
  }
  const url = new URL(request.url);
  if (url.search.length > 4096) return new Response(null, { status: 414 });
  const host = path[0] === "static" || path[0] === "array" ? POSTHOG_ASSETS_HOST : POSTHOG_HOST;
  // PostHog API paths end in a slash (/e/, /flags/): keep it
  const trailing = url.pathname.endsWith("/") ? "/" : "";
  const target = `${host}/${path.join("/")}${trailing}${url.search}`;

  const headers = new Headers();
  for (const name of FORWARD_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  // capture v1 sends the public project token as a bearer token, plus PostHog-* request ids
  const auth = request.headers.get("authorization");
  if (auth && /^Bearer phc_[A-Za-z0-9_-]+$/.test(auth)) headers.set("authorization", auth);
  request.headers.forEach((value, name) => {
    if (name.toLowerCase().startsWith("posthog-")) headers.set(name, value);
  });
  const ip = clientIp(request);
  if (ip !== "unknown") headers.set("x-forwarded-for", ip);

  let body: ArrayBuffer | undefined;
  if (request.method === "POST") {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return new Response(null, { status: 413 });
    body = await request.arrayBuffer();
    if (body.byteLength > MAX_BODY_BYTES) return new Response(null, { status: 413 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    serverLog("warn", "analytics relay: PostHog unreachable", {
      error_class: err instanceof Error ? err.name : "unknown",
    });
    return new Response(null, { status: 502 });
  }

  // fetch() has already decoded the body, so drop the encoding/length headers that described it
  const out = new Headers();
  for (const name of ["content-type", "cache-control", "etag", "last-modified", "retry-after"]) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

type Ctx = { params: Promise<{ path: string[] }> };

export function GET(request: Request, { params }: Ctx) {
  return relay(request, params);
}

export function POST(request: Request, { params }: Ctx) {
  return relay(request, params);
}
