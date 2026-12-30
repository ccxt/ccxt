import { int, onOff, type Env } from '../env.js';

// Market alerts are off unless a flag says otherwise. With every flag off this module answers
// undefined and the rest of the server behaves as if src/alerts did not exist, whatever the
// other ALERTS_* variables hold.

export interface AlertsConfig {
    tools: boolean; // the alert tools, the panel and the views' "Create alert" button
    events: boolean; // MCP Events: events/list, subscribe, unsubscribe, poll
    eventsOpenai: boolean; // subscriptions without an Alerts ID, for ChatGPT's own callback
    apiUrl: string; // origin of the alerts service, no path
    apiKey: string;
    timeoutMs: number;
    maxConcurrent: number;
    internalTest: boolean;
}

const FLAGS = [ 'ALERTS_TOOLS', 'ALERTS_EVENTS', 'ALERTS_EVENTS_OPENAI' ] as const;

export function alertsOn (env: Env): boolean {
    return FLAGS.some ((name) => onOff (env, name, false));
}

// Anything but production marks what it sends to PostHog and to the alerts service as a test,
// so a staging copy never counts in the usage numbers
export function alertsInternalTest (env: Env): boolean {
    return alertsOn (env) && (env['DEPLOYMENT_ENV'] ?? '').trim () !== 'production';
}

// http is for the service next door (loopback, a private address, a container's name)
const PRIVATE_HOST = /^(?:localhost|[a-z0-9_-]+|127\.[0-9.]+|10\.[0-9.]+|192\.168\.[0-9.]+|172\.(?:1[6-9]|2[0-9]|3[01])\.[0-9.]+|\[::1\])$/i;

function serviceOrigin (raw: string): string {
    let url: URL;
    try {
        url = new URL (raw);
    } catch (e) {
        throw new Error ('ALERTS_API_URL is not a URL');
    }
    const allowed = url.protocol === 'https:' || (url.protocol === 'http:' && PRIVATE_HOST.test (url.hostname));
    if (!allowed || url.origin !== raw.replace (/\/+$/, '')) {
        throw new Error ('ALERTS_API_URL must be an origin without a path: https, or http to a private address');
    }
    return url.origin;
}

export function loadAlertsConfig (env: Env): AlertsConfig | undefined {
    if (!alertsOn (env)) {
        return undefined;
    }
    // guessed wrong, all of production's analytics would be marked as tests, or the reverse
    if ((env['DEPLOYMENT_ENV'] ?? '').trim () === '') {
        throw new Error (FLAGS.join (', ') + ': each needs DEPLOYMENT_ENV ("production", "staging", ...)');
    }
    const url = (env['ALERTS_API_URL'] ?? '').trim ();
    const key = (env['ALERTS_API_KEY'] ?? '').trim ();
    if (url === '' || key === '') {
        throw new Error (FLAGS.join (', ') + ': each needs ALERTS_API_URL and ALERTS_API_KEY');
    }
    if (!/^[\x21-\x7e]{32,}$/.test (key)) {
        throw new Error ('ALERTS_API_KEY must be at least 32 characters without spaces');
    }
    const events = onOff (env, 'ALERTS_EVENTS', false);
    const eventsOpenai = onOff (env, 'ALERTS_EVENTS_OPENAI', false);
    if (eventsOpenai && !events) {
        throw new Error ('ALERTS_EVENTS_OPENAI needs ALERTS_EVENTS=on');
    }
    return {
        'tools': onOff (env, 'ALERTS_TOOLS', false),
        events,
        eventsOpenai,
        'apiUrl': serviceOrigin (url),
        'apiKey': key,
        // the service itself takes up to 10.5 s: less would count its slow answers as failures
        'timeoutMs': int (env, 'ALERTS_TIMEOUT_MS', 12000, 12000),
        'maxConcurrent': int (env, 'ALERTS_MAX_CONCURRENT', 16, 1),
        'internalTest': alertsInternalTest (env),
    };
}
