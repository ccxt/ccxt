import { randomInt } from 'node:crypto';
import type { Approval, Notice, TelegramSettings, TelegramView } from '../shared/types';

const HOUR = 3_600_000;
const PAIR_MS = 15 * 60_000;
const MAX_WAITING = 20;

export interface TelegramHooks {
  settings(): TelegramSettings | undefined;
  save(next: TelegramSettings | undefined): void;
  token(): string | undefined;
  /** Returns false when the approval is no longer open. */
  decide(id: string, ok: boolean): boolean;
  changed(): void;
}

class TelegramError extends Error {
  constructor(readonly code: number, message: string, readonly retryAfter = 0) {
    super(message);
  }
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export const approvalText = (a: Approval) =>
  cut([
    `Needs your decision: ${a.title}`,
    a.lines.map((l) => `${l.label}: ${l.value}`).join('\n'),
    a.why ? `The AI's reason: ${a.why}` : '',
    a.code ? 'This includes code. Read it in the app before you approve.' : '',
  ].filter(Boolean).join('\n\n'), 3500);

/**
 * Alerts and approvals on the user's phone through their own Telegram bot. This process asks Telegram for news, so
 * nothing on the computer is reachable from outside. The bot can answer open approvals and nothing else.
 */
export class Telegram {
  view: TelegramView = { status: 'off' };
  private run = 0;
  private abort?: AbortController;
  private code?: { value: string; until: number; tries: number };
  private outbox: (() => Promise<void>)[] = [];
  private sending = false;
  private dropped = 0;
  /** Telegram's message for each open approval, so its buttons can be taken away once it is settled. */
  private asked = new Map<string, { chat: number; message: Promise<number | undefined>; text: string }>();

  constructor(private hooks: TelegramHooks, private base = process.env.HARNESS_TELEGRAM ?? 'https://api.telegram.org') {}

  private async api(method: string, body: object, signal?: AbortSignal, token = this.hooks.token()) {
    let r: Response;
    try {
      r = await fetch(`${this.base}/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: signal ?? AbortSignal.timeout(20_000) });
    } catch {
      // The address contains the token, so the original error is not passed on.
      throw new TelegramError(0, 'Telegram did not answer. Check your connection.');
    }
    const answer: any = await r.json().catch(() => ({}));
    if (!answer.ok) throw new TelegramError(r.status, String(answer.description ?? `Telegram answered ${r.status}`), Number(answer.parameters?.retry_after) || 0);
    return answer.result;
  }

  private show(view: TelegramView) {
    this.view = view;
    this.hooks.changed();
  }

  /** Checks a token before it is saved. */
  async check(token: string) {
    if (!/^\d+:[\w-]{30,}$/.test(token)) throw new Error('This does not look like a bot token. BotFather sends one like 1234567890:AAH… after you create the bot.');
    try {
      const me = await this.api('getMe', {}, undefined, token);
      return String(me.username);
    } catch (e: any) {
      throw new Error(e.code === 401 || e.code === 404 ? 'Telegram does not know this token. Copy it again from BotFather.' : e.message);
    }
  }

  start() {
    this.stop();
    if (!this.hooks.settings() || !this.hooks.token()) return;
    void this.listen(++this.run);
  }

  stop() {
    this.run++;
    this.abort?.abort();
    this.outbox = [];
    this.asked.clear();
    this.code = undefined;
    this.show({ status: 'off' });
  }

  private refresh() {
    const s = this.hooks.settings();
    if (!s) return this.show({ status: 'off' });
    if (s.user) return this.show({ status: 'ready' });
    if (!this.code || this.code.until < Date.now()) this.code = { value: String(randomInt(1e7, 1e8)), until: Date.now() + PAIR_MS, tries: 0 };
    if (this.view.status !== 'pairing' || this.view.code !== this.code.value) this.show({ status: 'pairing', code: this.code.value });
  }

  private async listen(run: number) {
    let offset: number | undefined;
    let wait = 1000;
    while (run === this.run) {
      this.abort = new AbortController();
      try {
        // Before the user has pressed Start there is a code to renew, so look around more often.
        const paired = this.hooks.settings()?.user;
        if (this.view.status !== 'ready') this.refresh();
        const timer = setTimeout(() => this.abort?.abort(), 70_000);
        const updates: any[] = await this.api('getUpdates', { offset, timeout: paired ? 50 : 20, allowed_updates: ['message', 'callback_query'] }, this.abort.signal).finally(() => clearTimeout(timer));
        if (run !== this.run) return;
        wait = 1000;
        if (this.view.status === 'problem') this.refresh();
        for (const u of updates) {
          offset = u.update_id + 1;
          if (u.message) this.message(u.message);
          if (u.callback_query) this.pressed(u.callback_query);
        }
      } catch (e: any) {
        if (run !== this.run) return;
        const text = e.code === 401 || e.code === 404 ? 'Telegram no longer accepts this bot token.' : e.code === 409 ? 'Another program is using this bot. Give the app a bot of its own.' : e.message;
        if (this.view.error !== text) this.show({ status: 'problem', error: text });
        await new Promise((r) => setTimeout(r, Math.max(wait, e.retryAfter * 1000)));
        wait = Math.min(wait * 2, 60_000);
      }
    }
  }

  private message(m: any) {
    const s = this.hooks.settings();
    if (!s || m.chat?.type !== 'private' || !m.from || m.from.is_bot) return;
    if (s.user) {
      if (m.from.id === s.user) this.send(s.user, 'I send alerts and ask for approvals. To talk to the AI, write to it in the app on your computer.');
      return; // strangers get no answer at all
    }
    const given = /^\/start\s+(\d{8})\s*$/.exec(String(m.text ?? ''))?.[1] ?? /^\s*(\d{8})\s*$/.exec(String(m.text ?? ''))?.[1];
    if (!given || !this.code || this.code.until < Date.now()) return;
    if (given !== this.code.value) {
      // Eight digits and five tries: nobody gets in by guessing.
      if (++this.code.tries >= 5) { this.code = undefined; this.refresh(); }
      return;
    }
    this.code = undefined;
    this.hooks.save({ ...s, user: m.from.id, name: cut(String(m.from.first_name ?? m.from.username ?? 'You'), 60) });
    this.refresh();
    this.send(m.from.id, 'Connected. Alerts and decisions from CCXT Harness will arrive here while the app is running and your computer is awake.');
  }

  private pressed(q: any) {
    const s = this.hooks.settings();
    if (!s?.user || q.from?.id !== s.user || q.message?.chat?.type !== 'private') return;
    const [, yes, id] = /^([yn]):(.+)$/.exec(String(q.data ?? '')) ?? [];
    const open = id !== undefined && s.approvals && this.hooks.decide(id, yes === 'y');
    void this.api('answerCallbackQuery', { callback_query_id: q.id, text: open ? (yes === 'y' ? 'Approved' : 'Declined') : 'This request is no longer open. Nothing was done.', show_alert: !open }).catch(() => {});
    if (!open) void this.api('editMessageReplyMarkup', { chat_id: s.user, message_id: q.message.message_id }).catch(() => {});
  }

  /** One message at a time, with a pause, because Telegram refuses bots that send in bursts. */
  private queue(work: () => Promise<void>, urgent = false) {
    if (!urgent && this.outbox.length >= MAX_WAITING) return void this.dropped++;
    if (urgent) this.outbox.unshift(work);
    else this.outbox.push(work);
    if (!this.sending) void this.drain();
  }

  private async drain() {
    this.sending = true;
    while (this.outbox.length) {
      const work = this.outbox.shift()!;
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          await work();
          break;
        } catch (e: any) {
          if (e.code !== 0 && e.code !== 429 && e.code < 500) break; // for example, the user blocked the bot
          await new Promise((r) => setTimeout(r, Math.max(e.retryAfter * 1000, 2000 * 2 ** attempt)));
        }
      }
      if (!this.outbox.length && this.dropped) {
        const n = this.dropped;
        this.dropped = 0;
        const user = this.hooks.settings()?.user;
        if (user) this.send(user, `${n} more alerts are in the app.`);
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    this.sending = false;
  }

  private send(chat: number, text: string) {
    this.queue(async () => void (await this.api('sendMessage', { chat_id: chat, text: cut(text, 4000), link_preview_options: { is_disabled: true } })));
  }

  private get user() {
    const s = this.hooks.settings();
    return s?.user && this.hooks.token() ? s : undefined;
  }

  notice(n: Pick<Notice, 'title' | 'text'>) {
    const s = this.user;
    if (s?.alerts) this.send(s.user!, `${n.title}\n\n${n.text}`);
  }

  /** What became of something the user approved. Sent even with alerts off, because they acted on it from here. */
  outcome(text: string) {
    const s = this.user;
    if (s?.approvals) this.send(s.user!, text);
  }

  test() {
    const s = this.user;
    if (!s) throw new Error('Connect your phone first.');
    this.send(s.user!, 'This is a test from CCXT Harness. Alerts will look like this.');
  }

  ask(a: Approval) {
    const s = this.user;
    if (!s?.approvals) return;
    const text = approvalText(a);
    let sent!: (id: number | undefined) => void;
    const message = new Promise<number | undefined>((r) => (sent = r));
    this.asked.set(a.id, { chat: s.user!, message, text });
    setTimeout(() => sent(undefined), HOUR).unref();
    this.queue(async () => {
      if (!this.asked.has(a.id) || a.expires < Date.now()) return sent(undefined); // settled while this waited its turn
      const minutes = Math.max(1, Math.round((a.expires - Date.now()) / 60_000));
      const m = await this.api('sendMessage', {
        chat_id: s.user, text: `${text}\n\nWithout an answer it declines itself in ${minutes} minutes.`, link_preview_options: { is_disabled: true },
        reply_markup: { inline_keyboard: [[{ text: 'Approve', callback_data: `y:${a.id}` }, { text: 'Decline', callback_data: `n:${a.id}` }]] },
      });
      sent(m.message_id);
    }, true);
  }

  settled(id: string, result: string) {
    const asked = this.asked.get(id);
    this.asked.delete(id);
    void asked?.message.then((message_id) => {
      if (message_id) this.queue(async () => void (await this.api('editMessageText', { chat_id: asked.chat, message_id, text: `${asked.text}\n\n${result}`, link_preview_options: { is_disabled: true } })), true);
    });
  }
}
