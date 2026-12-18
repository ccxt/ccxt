// PostHog settings shared by the browser (instrumentation-client.ts), the /cx-relay route
// and the server client (lib/posthog-server.ts).
//
// Off unless the build sets NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: local dev, forks and CI make no
// analytics requests and do not load posthog-js or posthog-node. Same project, host and
// privacy settings as the docs site (docs/website/src/lib/analytics.ts). README.md, "Analytics",
// lists what is sent.

export const POSTHOG_TOKEN = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN ?? "";
export const analyticsEnabled = POSTHOG_TOKEN.length > 0;

// PostHog ingestion host (EU cloud unless the build says otherwise).
export const POSTHOG_HOST = (process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://eu.i.posthog.com").replace(/\/+$/, "");
// eu.i.posthog.com -> eu-assets.i.posthog.com (the browser SDK's static assets)
export const POSTHOG_ASSETS_HOST = POSTHOG_HOST.replace(
  /^https:\/\/(\w+)\.i\.posthog\.com$/,
  "https://$1-assets.i.posthog.com",
);

// The playground's own path that app/cx-relay/[...path]/route.ts forwards to PostHog (ad
// blockers drop requests to *.posthog.com). Same name as the docs site's relay.
export const INGEST_PATH = "/cx-relay";
