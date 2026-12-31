import type { AccountConfig, LossCount } from '../shared/types';

export interface Reading {
  equityUsd: number;
  held: Record<string, number>;
  /** Why this value cannot be trusted. A loss that is only a missing price must not sell everything. */
  problem?: string;
}

export interface LossHost {
  /** As it is now, or nothing if the account was removed. */
  config(id: string): AccountConfig | undefined;
  save(id: string, count: LossCount): void;
  refresh(id: string): Promise<void>;
  /** One try at closing everything. Answers with what is still open. */
  flatten(id: string): Promise<string[]>;
  stopStrategies(id: string, why: string): void;
  notice(level: 'info' | 'warn' | 'critical', title: string, text: string): void;
}

const BLIND_MS = 10 * 60_000;
const money = (v: number) => `$${v.toFixed(2)}`;

export const lossText = (hit: NonNullable<LossCount['hit']>) =>
  `The total-loss stop was reached on ${new Date(hit.time).toISOString().slice(0, 16).replace('T', ' ')} UTC, ${money(hit.lostUsd)} down. Only orders that close something are allowed, until the user starts the count again in Settings, Accounts and limits.`;

/**
 * Closes an account for good once it has lost what its user allows in total. It cannot tell a withdrawal from a loss, so
 * the user starts the count again after moving money. It acts on two complete readings in a row, never on one.
 */
export class LossStop {
  private over = new Map<string, number>();
  private blind = new Map<string, { since: number; told?: boolean }>();
  private closing = new Set<string>();
  private timers = new Set<NodeJS.Timeout>();
  private ended = false;

  constructor(private host: LossHost, private pace = 1000) {}

  seen(config: AccountConfig, reading: Reading, now = Date.now()) {
    const { id, limits: { totalLossUsd: most, lossCount: count } } = config;
    if (!most) return this.forget(id);
    if (count?.hit) {
      if (!count.hit.done) void this.close(id);
      return;
    }
    if (reading.problem || !Number.isFinite(reading.equityUsd)) return this.failed(config, reading.problem ?? 'its value could not be worked out', now);
    this.blind.delete(id);
    if (!count) {
      // An account that holds less than the limit could never lose that much, so the count waits for the money.
      if (reading.equityUsd > most) this.host.save(id, { from: reading.equityUsd, since: now, held: reading.held });
      return;
    }
    const lostUsd = count.from - reading.equityUsd;
    if (lostUsd < most) return void this.over.delete(id);
    const first = this.over.get(id);
    if (first === undefined) {
      this.over.set(id, now);
      this.later(3 * this.pace, () => void this.host.refresh(id));
      return;
    }
    if (now - first < 2.5 * this.pace) return;
    this.over.delete(id);
    this.host.save(id, { ...count, hit: { time: now, lostUsd } });
    this.host.stopStrategies(id, 'Stopped by the total-loss stop');
    this.host.notice('critical', `Total-loss stop: ${config.name}`, `The account is worth ${money(reading.equityUsd)}, which is ${money(lostUsd)} less than the ${money(count.from)} it started from. Your limit is ${money(most)}. Everything the app opened is being closed now.`);
    void this.close(id);
  }

  /** The account could not be read, so nobody knows how much it has lost. */
  failed(config: AccountConfig, why: string, now = Date.now()) {
    const { id, limits } = config;
    if (!limits.totalLossUsd || limits.lossCount?.hit) return;
    const b = this.blind.get(id) ?? { since: now };
    this.blind.set(id, b);
    if (b.told || now - b.since < BLIND_MS) return;
    b.told = true;
    this.host.notice('critical', `The total-loss stop of ${config.name} cannot see the account`, `For 10 minutes it has not known what the account is worth, so it would not act on a loss. Look at the exchange itself. (${why.slice(0, 300)})`);
  }

  private async close(id: string) {
    if (this.closing.has(id)) return;
    this.closing.add(id);
    try {
      for (let tries = 1; ; tries++) {
        const count = this.host.config(id)?.limits.lossCount;
        if (this.ended || !count?.hit || count.hit.done) return; // the user started the count again
        const left = await this.host.flatten(id).catch((e) => [String(e.message)]);
        const config = this.host.config(id);
        if (this.ended || config?.limits.lossCount?.since !== count.since) return;
        if (!left.length) {
          this.host.save(id, { ...count, hit: { ...count.hit, done: true } });
          this.host.notice('critical', `Closed: ${config.name}`, 'The total-loss stop closed everything the app had opened there. Nothing new is opened until you start the count again in Settings, Accounts and limits.');
          return;
        }
        if (tries === 5 || tries % 30 === 0) this.host.notice('critical', `Not everything could be closed: ${config.name}`, `The total-loss stop keeps trying, but look at the exchange yourself. Still open: ${left.slice(0, 5).join('; ').slice(0, 500)}`);
        await new Promise<void>((r) => this.later((tries < 6 ? 2 * tries : tries < 20 ? 60 : 600) * this.pace, r));
      }
    } finally {
      this.closing.delete(id);
    }
  }

  private later(ms: number, work: () => void) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      work();
    }, ms);
    this.timers.add(timer);
  }

  forget(id: string) {
    this.over.delete(id);
    this.blind.delete(id);
  }

  end() {
    this.ended = true;
    for (const t of this.timers) clearTimeout(t);
  }
}
