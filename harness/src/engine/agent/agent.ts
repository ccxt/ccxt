import type { ChatItem, Desk, ProviderConfig } from '../../shared/types';
import type { Attachment } from '../../shared/files';
import { uid, type Store } from '../store';
import { COMPACT, SYSTEM } from './prompt';
import { SignInEnded } from './chatgpt';
import { makeProvider, type Key, type Message, type ToolCall } from './providers';
import type { buildTools } from './tools';

const MAX_STEPS = 40;
const MAX_RESULT = 40_000;

interface Turn {
  text: string;
  /** false when a watch, the clock or a strategy started it, so nobody may be there to read. */
  attended: boolean;
  external: boolean;
  files?: Attachment[];
}

interface History {
  messages: Message[];
  external: boolean;
}

export interface AgentHooks {
  provider(): { config: ProviderConfig; key: Key } | undefined;
  state(deskId: string): unknown;
  notes(): string;
  tools: ReturnType<typeof buildTools>;
  chat(deskId: string, item: ChatItem): void;
  stream(deskId: string, id: string, delta: string): void;
  desk(deskId: string): Desk;
  changed(deskId: string): void;
}

/** One conversation per desk. Desks run side by side; within a desk, turns run one at a time. */
export class Agent {
  private queue: Turn[] = [];
  private history: History;
  private abort?: AbortController;
  private blocked = 0;

  constructor(readonly deskId: string, private store: Store, private hooks: AgentHooks) {
    this.history = store.read(this.file, { messages: [], external: false });
  }

  private get file() {
    return `chats/${this.deskId}.json`;
  }

  get busy() {
    return Boolean(this.abort);
  }

  get waiting() {
    return this.blocked > 0;
  }

  /** The approval card is up, so the sidebar can show that this desk needs the user. */
  async block<T>(work: Promise<T>) {
    this.blocked++;
    this.hooks.changed(this.deskId);
    try {
      return await work;
    } finally {
      this.blocked--;
      this.hooks.changed(this.deskId);
    }
  }

  say(role: ChatItem['role'], text: string, id = uid('msg'), files?: string[]) {
    this.hooks.chat(this.deskId, { id, time: Date.now(), role, text, files });
  }

  send(turn: Turn) {
    this.queue.push(turn);
    if (!this.busy) void this.loop();
  }

  stop() {
    this.queue = [];
    this.abort?.abort();
  }

  reset() {
    this.stop();
    this.history = { messages: [], external: false };
    this.save();
  }

  private save() {
    this.store.write(this.file, this.history);
  }

  private async loop() {
    while (this.queue.length) {
      this.abort = new AbortController();
      this.hooks.changed(this.deskId);
      try {
        await this.turn(this.queue.shift()!, this.abort.signal);
      } catch (e: any) {
        if (this.abort.signal.aborted) this.say('event', 'Stopped.');
        else this.say('error', explain(e));
      }
      this.save();
      this.abort = undefined;
      this.hooks.changed(this.deskId);
    }
  }

  private frame(turn: Turn) {
    const body = turn.attended ? turn.text : `<event>\n${turn.text}\n</event>`;
    return `${body}\n\n<desk_state>${JSON.stringify(this.hooks.state(this.deskId))}</desk_state>`;
  }

  private async turn(turn: Turn, signal: AbortSignal) {
    const setup = this.hooks.provider();
    if (!setup) {
      this.say('error', 'No AI provider is set up yet. Open Settings and add one.');
      return;
    }
    const provider = makeProvider(setup.config, setup.key);
    const { messages } = this.history;
    // Outside text stays in the history, so once a desk has read any, every later turn counts as influenced by it.
    this.history.external ||= turn.external;
    const notes = messages.length ? '' : this.hooks.notes();
    messages.push({ role: 'user', text: (notes ? `<notes_about_the_user>\n${notes}\n</notes_about_the_user>\n\n` : '') + this.frame(turn), files: turn.files });
    const ctx = {
      deskId: this.deskId,
      signal,
      taint: () => void (this.history.external = true),
      tainted: () => this.history.external,
    };
    let lengthRetries = 0;
    for (let step = 0; step < MAX_STEPS; step++) {
      const id = uid('msg');
      const reply = await provider.run({ system: SYSTEM, messages, tools: this.hooks.tools.defs, signal, onText: (d) => this.hooks.stream(this.deskId, id, d) });
      const { usage } = this.hooks.desk(this.deskId);
      usage.input += reply.usage.input;
      usage.output += reply.usage.output;
      usage.cached += reply.usage.cached;
      if (reply.stop === 'length') {
        if (lengthRetries++ > 0) throw new Error('The model ran out of room twice. Ask for something smaller, or pick a model with a larger output limit.');
        messages.push({ role: 'user', text: 'Your last reply was cut off by the output limit and was discarded. Do it in smaller steps.' });
        continue;
      }
      if (reply.message.text.trim()) this.say('assistant', reply.message.text.trim(), id);
      if (reply.stop === 'refusal') {
        this.say('error', 'The model declined this request.');
        return;
      }
      messages.push(reply.message);
      if (!reply.message.calls.length) {
        if (reply.usage.input > (setup.config.contextLimit ?? 120_000)) await this.compact(provider, signal);
        return;
      }
      const results = await Promise.all(reply.message.calls.map((c) => this.call(c, ctx)));
      // The user can steer while the AI works: their message joins at the next step.
      const waiting = this.queue.filter((t) => t.attended);
      this.queue = this.queue.filter((t) => !t.attended);
      this.history.external ||= waiting.some((t) => t.external);
      messages.push({ role: 'tool', results, note: waiting.length ? waiting.map((t) => `The user added while you were working:\n${t.text}`).join('\n\n') : undefined, files: waiting.flatMap((t) => t.files ?? []) });
      this.save();
      if (signal.aborted) throw new Error('stopped');
    }
    this.say('event', `Paused after ${MAX_STEPS} steps. Send a message to continue.`);
  }

  private async call(call: ToolCall, ctx: any) {
    const tool = this.hooks.tools.get(call.name);
    const id = uid('tool');
    const fail = (text: string) => ({ id: call.id, text, error: true });
    if (!tool) return fail(`There is no tool called "${call.name}".`);
    if (call.invalid !== undefined) return fail(`The arguments were not valid JSON: ${call.invalid.slice(0, 300)}`);
    const parsed = tool.input.safeParse(call.args);
    if (!parsed.success) return fail(`Wrong arguments: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}`);
    const label = tool.label(parsed.data);
    const show = (status: 'running' | 'ok' | 'error', detail?: string) =>
      this.hooks.chat(this.deskId, { id, time: Date.now(), role: 'tool', text: '', tool: { name: call.name, label, status, detail } });
    show('running');
    try {
      const value = await Promise.race([
        tool.run(parsed.data, ctx),
        new Promise<never>((_, reject) => ctx.signal.addEventListener('abort', () => reject(new Error('Stopped by the user')), { once: true })),
      ]);
      const text = typeof value === 'string' ? value : JSON.stringify(value);
      show('ok', text.slice(0, 4000));
      return { id: call.id, text: text.length > MAX_RESULT ? `${text.slice(0, MAX_RESULT)}\n[cut off: ${text.length} characters in total, ask for less]` : text };
    } catch (e: any) {
      const text = String(e?.message ?? e).slice(0, 2000);
      show('error', text);
      return fail(text);
    }
  }

  /** Replace a long history with a summary. The new history starts clean, so nothing refers to removed turns. */
  private async compact(provider: ReturnType<typeof makeProvider>, signal: AbortSignal) {
    this.say('event', 'Summarising the conversation to save room.');
    const reply = await provider.run({ system: SYSTEM, messages: [...this.history.messages, { role: 'user', text: COMPACT }], tools: this.hooks.tools.defs, signal, onText: () => {} });
    if (!reply.message.text.trim()) return;
    this.history = {
      external: this.history.external,
      messages: [
        { role: 'user', text: `<summary_of_earlier_conversation>\n${reply.message.text}\n</summary_of_earlier_conversation>` },
        { role: 'assistant', text: 'Understood. I have the desk.', calls: [] },
      ],
    };
  }
}

export function explain(e: any): string {
  const status = e?.status;
  const text = String(e?.message ?? e).slice(0, 400);
  if (e instanceof SignInEnded) return text;
  const code = String(e?.code ?? e?.error?.code ?? '');
  if (code === 'subscription_sharing_usage_limit_exceeded') return 'You have reached a usage limit of your ChatGPT plan, or the limit you set for this app. See chatgpt.com/settings/usage, or choose another AI in Settings.';
  if (code === 'subscription_sharing_user_not_eligible') return 'This ChatGPT account or workspace may not use its plan in other apps. Choose another AI in Settings.';
  if (/^subscription_sharing_(usage|user)_unavailable$/.test(code)) return 'OpenAI could not check your ChatGPT plan just now. Try again in a few minutes.';
  if (status === 401 || status === 403) return `The AI provider rejected the key. Check it in Settings. (${text})`;
  if (status === 404) return `The AI provider does not know this model. Pick another in Settings. (${text})`;
  if (status === 429) return `The AI provider says you are over its rate or spending limit. (${text})`;
  if (e?.name === 'APIConnectionError' || /ECONNREFUSED|fetch failed|Connection error/i.test(text)) return `Could not reach the AI provider. If it runs on this computer, check that it is started. (${text})`;
  return text;
}
