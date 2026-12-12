import { ToolError } from '../../../ts/errors.js';
import { RateLimiter, type Budget } from '../limits.js';
import { currentCallScope } from '../scope.js';

// fetch_route on the hosted server, between the tool and the CCXT order router.
//
// Every hosted call reaches the router from this one machine, so the router sees one client:
// it limits anonymous callers per IP address (5 requests a second in production), or per API
// key when ROUTER_API_KEY is set. Without a guard, one heavy user of this server would spend
// that budget for everyone, and a burst would get the machine's address throttled by the
// router. The guard, in order:
// - answers identical requests from a short cache and coalesces identical requests in flight
//   (neither reaches the router, so neither spends a budget);
// - per user: a small token bucket per rate-limit identity (a ChatGPT user, an IP address) and
//   a larger one per host egress address (every Claude user shares a few of those);
// - for the whole server: one bucket sized below the router's limit for this machine, a cap
//   on requests in flight, and a pause for as long as the router asks after a 429;
// - a timeout below the server's per-call deadline.
// Refusals are RATE_LIMITED with retryAfterSeconds, like the exchange guard's.
// Only fetchRoute is exposed: execute needs accounts, which this server does not have.

export interface RouterGuardOptions {
    client: Budget; // per rate-limit identity of one user
    host: Budget; // per host egress address (shared by every user of that host)
    global: Budget; // every router request this server makes
    maxConcurrent: number; // router requests in flight at once
    cacheMs: number; // identical requests within this window share one answer
    cacheMaxEntries: number;
    maxKeys: number; // per-user buckets kept (least recently used go first)
    now?: () => number;
}

interface Cached {
    value: any;
    storedAt: number;
}

const DEFAULT_PAUSE_SECONDS = 1;

function retryAfterOf (error: any): number | undefined {
    const match = /retry after ([0-9]+(?:\.[0-9]+)?)s/.exec (String (error?.message ?? ''));
    return (match === null) ? undefined : Number (match[1]);
}

function isRateLimited (error: any): boolean {
    const name = String (error?.constructor?.name ?? error?.name ?? '');
    return name === 'RateLimitExceeded' || name === 'DDoSProtection' || /rate limit/i.test (String (error?.message ?? ''));
}

// the cache key: every argument that changes the answer, in a fixed order
function requestKey (from: string, to: string, params: Record<string, any>): string {
    const sorted: Record<string, any> = {};
    for (const key of Object.keys (params).sort ()) {
        sorted[key] = params[key];
    }
    return JSON.stringify ([ String (from).toUpperCase (), String (to).toUpperCase (), sorted ]);
}

export class RouterGuard {
    private inner: any;
    private options: RouterGuardOptions;
    private now: () => number;
    private limiter: RateLimiter;
    private cache = new Map<string, Cached> ();
    private inFlight = new Map<string, Promise<any>> ();
    private running = 0;
    private pausedUntil = 0;
    readonly stats = { 'requests': 0, 'cacheHits': 0, 'coalesced': 0, 'refusedClient': 0, 'refusedGlobal': 0, 'refusedBusy': 0, 'refusedPaused': 0, 'routerRateLimited': 0 };

    constructor (inner: any, options: RouterGuardOptions) {
        this.inner = inner;
        this.options = options;
        this.now = options.now ?? Date.now;
        this.limiter = new RateLimiter (options.maxKeys + 1, this.now);
    }

    async fetchRoute (from: string, to: string, params: Record<string, any> = {}): Promise<any> {
        const key = requestKey (from, to, params);
        const now = this.now ();
        const cached = this.cache.get (key);
        if (cached !== undefined && now - cached.storedAt < this.options.cacheMs) {
            this.stats.cacheHits += 1;
            return cached.value;
        }
        const pending = this.inFlight.get (key);
        if (pending !== undefined) {
            this.stats.coalesced += 1;
            return pending;
        }
        this.admit (now);
        const request = this.call (from, to, params, key);
        this.inFlight.set (key, request);
        try {
            return await request;
        } finally {
            this.inFlight.delete (key);
        }
    }

    // throws RATE_LIMITED, or takes one token from the user's bucket and one from the
    // server's. The user's bucket is checked first, so a refused user never spends the
    // server's budget; a request the server's budget refuses gives the user's token back
    private admit (now: number): void {
        const scope = currentCallScope ();
        const host = scope?.clientBudget === 'host';
        const identity = 'route:' + (scope?.clientKey ?? 'unknown');
        if (now < this.pausedUntil) {
            this.stats.refusedPaused += 1;
            throw this.refuse ('the order router asked this server to slow down', Math.ceil ((this.pausedUntil - now) / 1000));
        }
        if (this.running >= this.options.maxConcurrent) {
            this.stats.refusedBusy += 1;
            throw this.refuse ('too many route quotes are already in progress on this shared server', 1);
        }
        const budget = host ? this.options.host : this.options.client;
        const userWait = this.limiter.take (identity, budget, 1);
        if (userWait !== undefined) {
            this.stats.refusedClient += 1;
            const what = host ? 'this assistant\'s users together' : 'one user';
            throw this.refuse ('fetch_route allows ' + budget.perMinute + ' route quotes a minute for ' + what + ' on this shared server', userWait);
        }
        const globalWait = this.limiter.take ('route:global', this.options.global, 1);
        if (globalWait !== undefined) {
            this.limiter.give (identity, budget, 1);
            this.stats.refusedGlobal += 1;
            throw this.refuse ('the order router is busy on this shared server', globalWait);
        }
    }

    private async call (from: string, to: string, params: Record<string, any>, key: string): Promise<any> {
        this.running += 1;
        this.stats.requests += 1;
        try {
            const value = await this.inner.fetchRoute (from, to, params);
            this.remember (key, value);
            return value;
        } catch (error: any) {
            if (isRateLimited (error)) {
                // the router refused this machine: stop sending for as long as it says, so
                // the whole server backs off instead of every user retrying into it
                this.stats.routerRateLimited += 1;
                const seconds = retryAfterOf (error) ?? DEFAULT_PAUSE_SECONDS;
                this.pausedUntil = Math.max (this.pausedUntil, this.now () + seconds * 1000);
                throw this.refuse ('the order router is rate limiting this shared server', Math.max (1, Math.ceil (seconds)));
            }
            throw error;
        } finally {
            this.running -= 1;
        }
    }

    private remember (key: string, value: any): void {
        if (this.options.cacheMs <= 0) {
            return;
        }
        this.cache.delete (key);
        this.cache.set (key, { value, 'storedAt': this.now () });
        while (this.cache.size > this.options.cacheMaxEntries) {
            this.cache.delete (this.cache.keys ().next ().value as string);
        }
    }

    private refuse (message: string, retryAfterSeconds: number): ToolError {
        return new ToolError ('RATE_LIMITED', message, {
            'retryable': true,
            'retryAfterSeconds': retryAfterSeconds,
            'hint': 'wait ' + retryAfterSeconds + 's before calling fetch_route again; do not retry in a loop',
        });
    }
}
