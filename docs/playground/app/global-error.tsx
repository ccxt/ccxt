"use client";

// Root error boundary. It replaces the root layout when rendering fails, so it renders its
// own <html>/<body>. An error boundary catches the error before PostHog's exception
// autocapture sees it, so report it here (a no-op when analytics is off).
import { useEffect } from "react";

type CaptureClient = { captureException: (error: unknown) => void };

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    (globalThis as { __ccxtPosthog?: CaptureClient }).__ccxtPosthog?.captureException(error);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "2rem" }}>
        <h1>Something went wrong</h1>
        <p>The playground hit an unexpected error.</p>
        <button type="button" onClick={() => reset()}>
          Try again
        </button>
      </body>
    </html>
  );
}
