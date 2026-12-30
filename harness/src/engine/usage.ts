import crypto from 'node:crypto';
import type { ReleaseConfig } from '../shared/release';
import type { UsageSettings } from '../shared/types';

/** Everything a count holds. The text in Settings lists the same things, so change both together. */
export function usageEvent(event: 'app installed' | 'app used', id: string, version: string, key: string) {
  return {
    api_key: key, event, distinct_id: id,
    // No profile, no place, and an empty address in place of the real one.
    properties: { version, system: process.platform, chip: process.arch, $process_person_profile: false, $geoip_disable: true, $ip: '0.0.0.0' },
  };
}

/** Counts installs and daily use, for people who agreed. Never sees keys, orders, chats, markets or accounts. */
export class Usage {
  private timer?: NodeJS.Timeout;
  private sending = false;

  constructor(private config: ReleaseConfig['usage'], private version: string, private read: () => UsageSettings | undefined, private save: (next: UsageSettings) => void) {
    if (!config) return;
    this.timer = setInterval(() => void this.ping(), 3_600_000);
    void this.ping();
  }

  get available() {
    return Boolean(this.config);
  }

  /** Saying no also forgets the random number, so a later yes cannot be tied to it. */
  choose(allowed: boolean) {
    const now = this.read();
    this.save(allowed ? { ...now, allowed, id: now?.id ?? crypto.randomUUID() } : { allowed });
    return this.ping();
  }

  async ping() {
    const now = this.read();
    const today = new Date().toISOString().slice(0, 10);
    if (!this.config || !now?.allowed || !now.id || now.last === today || this.sending) return;
    this.sending = true;
    try {
      for (const event of now.counted ? (['app used'] as const) : (['app installed', 'app used'] as const)) {
        const res = await fetch(this.config.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(usageEvent(event, now.id, this.version, this.config.key)), signal: AbortSignal.timeout(15_000) });
        if (!res.ok) return;
        const latest = this.read();
        if (latest?.id !== now.id) return; // the user changed their mind meanwhile
        this.save({ ...latest, counted: true, ...(event === 'app used' && { last: today }) });
      }
    } catch {
      // Offline or blocked. The next hour tries again.
    } finally {
      this.sending = false;
    }
  }

  close() {
    clearInterval(this.timer);
  }
}
