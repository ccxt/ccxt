// Runs before the app's frontend code (Next.js instrumentation-client). Initialises PostHog
// once, as PostHog's Next.js guide shows. With no project token at build time it does
// nothing: posthog-js is loaded with a dynamic import inside the enabled branch, so a build
// without a token ships none of it. Settings match the docs site
// (docs/website/src/instrumentation-client.ts).
import { POSTHOG_TOKEN, INGEST_PATH } from "@/lib/analytics";
import { BASE_PATH } from "@/lib/basePath";

// the env var itself (not a derived flag): when the build defines it empty, as the Docker
// build does without a token, this folds to `if ("")` and the posthog-js chunk is dropped
if (process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN) {
  void import("posthog-js").then(({ default: posthog }) => {
    posthog.init(POSTHOG_TOKEN, {
      // through the playground's own origin: app/cx-relay forwards it to PostHog
      api_host: BASE_PATH + INGEST_PATH,
      ui_host: process.env.NEXT_PUBLIC_POSTHOG_UI_HOST || "https://eu.posthog.com",
      // PostHog's recommended settings: pageviews and pageleaves on client-side navigation
      // and autocapture of clicks
      defaults: "2026-08-30",
      // Privacy: no cookies or browser storage, no person profiles, Do Not Track honoured,
      // no session recording. Cookieless tracking must be enabled in the PostHog project
      // (Settings > Project > Web analytics), or PostHog discards these events.
      cookieless_mode: "always",
      person_profiles: "never",
      respect_dnt: true,
      capture_performance: { web_vitals: true },
      // unhandled errors and promise rejections in the browser, as $exception events
      capture_exceptions: true,
      disable_session_recording: true,
    });
    // app/global-error.tsx reports render errors that an error boundary caught
    (globalThis as { __ccxtPosthog?: typeof posthog }).__ccxtPosthog = posthog;
  });
}
