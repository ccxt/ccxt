import type { ChatItem, Desk, ProviderConfig } from '../../shared/types';
import type { Attachment } from '../../shared/files';
import { uid, type Store } from '../store';
import { COMPACT, SYSTEM } from './prompt';
import { SignInEnded } from './chatgpt';
import { makeProvider, type Key, type Message, type Reply, type Request, type ToolCall } from './providers';
import { namedLimit, recent, sizeOf, tooLong, transcript } from './room';
import type { buildTools } from './tools';
import { QUIET } from '../heartbeat';

const MAX_STEPS = 40;
const MAX_RESULT = 40_000;
/** Tokens of history before it is summarised, for a model whose size we do not know. */
const ROOM = 120_000;
/** A check-in starts hours after the last turn, when no provider still has the history cached. A long one is cheaper to summarise first. */
const COLD_ROOM = 40_000;
/** A quiet check-in that only looked is taken out of the history again, so weeks of them add nothing. */
const LOOKS = /^(market_|best_route|prediction_search|portfolio|order_types|strategy_inspect|recording_list|chart_read|playbook_read|remember|chat_search|screen_look)/;

interface Turn {
  text: string;
  /** false when a watch, the clock or a strategy started it, so nobody may be there to read. */
  attended: boolean;
  external: boolean;
  files?: Attachment[];
  /** A check-in. Its last words go to the user as a notification, unless there is nothing to say. */
  checkIn?: (text: string) => void;
  /** Stays in the conversation even when there was nothing to say. */
  keep?: boolean;
  /** Nobody may be there to see the error in the chat. */
  failed?: (why: string) => void;
}

interface History {
  messages: Message[];
  external: boolean;
  /** What the provider counted, and for how many messages. */
  counted?: { tokens: number; messages: number };
  /** The memory as this conversation last saw it. */
  memory?: string;
}

export interface AgentHooks {
  provider(): { config: ProviderConfig; key: Key } | undefined;
  /** `peek` leaves what the user did on the charts for the next real turn. */
  state(deskId: string, peek: boolean): unknown;
  memory(outside: boolean): string;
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
  /** Set when a model turned out to take less than we thought. */
  private learned?: { model: string; room: number };
  private warned = false;

  constructor(readonly deskId: string, private store: Store, private hooks: AgentHooks) {
    this.history = store.read(this.file, { messages: [], external: false });
  }

  private get file() {
    return `chats/${this.deskId}.json`;
  }

  get busy() {
    return Boolean(this.abort);
  }

  /** This desk has read text by strangers. */
  get outside() {
    return this.history.external;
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

  private save() {
    this.store.write(this.file, this.history);
  }

  private async loop() {
    while (this.queue.length) {
      const turn = this.queue.shift()!;
      this.abort = new AbortController();
      this.hooks.changed(this.deskId);
      try {
        await this.turn(turn, this.abort.signal);
      } catch (e: any) {
        if (this.abort.signal.aborted) this.say('event', 'Stopped.');
        else {
          this.say('error', explain(e));
          turn.failed?.(explain(e));
        }
      }
      this.save();
      this.abort = undefined;
      this.hooks.changed(this.deskId);
    }
  }

  private frame(turn: Turn) {
    const body = turn.attended ? turn.text : `<event>\n${turn.text}\n</event>`;
    return `${body}\n\n<desk_state>${JSON.stringify(this.hooks.state(this.deskId, Boolean(turn.checkIn)))}</desk_state>`;
  }

  /** Sent when a conversation starts, and again when the user or another desk has changed it. */
  private memory() {
    const now = this.hooks.memory(this.history.external);
    if (now === (this.history.memory ?? '')) return '';
    this.history.memory = now;
    return `<memory>\n${now || '(empty)'}\n</memory>\n\n`;
  }

  /** The instructions and tools, which go with every call. */
  private get fixed() {
    return (SYSTEM.length + JSON.stringify(this.hooks.tools.defs).length) / 3.5;
  }

  private size() {
    const { counted, messages } = this.history;
    return (counted?.tokens ?? this.fixed) + messages.slice(counted?.messages ?? 0).reduce((n, m) => n + sizeOf(m), 0);
  }

  private room(config: ProviderConfig) {
    const room = Math.min(config.contextLimit ?? ROOM, this.learned?.model === config.model ? this.learned.room : Infinity);
    // Summarising a conversation that is short already would only cost money, at every turn.
    return Math.max(room, this.fixed + 5000);
  }

  private async turn(turn: Turn, signal: AbortSignal) {
    const setup = this.hooks.provider();
    if (!setup) {
      this.say('error', 'No AI provider is set up yet. Open Settings and add one.');
      return;
    }
    const provider = makeProvider(setup.config, setup.key);
    // Outside text stays in the history, so once a desk has read any, every later turn counts as influenced by it.
    this.history.external ||= turn.external;
    if (turn.checkIn && this.history.messages.length && this.size() > Math.min(COLD_ROOM, this.room(setup.config))) await this.compact(provider, setup.config, signal);
    const before = { history: this.history, messages: this.history.messages.length, counted: this.history.counted, memory: this.history.memory };
    const task: Message = { role: 'user', text: this.memory() + this.frame(turn), files: turn.files };
    this.history.messages.push(task);
    let changed = false;
    const ctx = {
      deskId: this.deskId,
      signal,
      taint: () => void (this.history.external = true),
      tainted: () => this.history.external,
      attended: turn.attended,
      pictures: [] as Attachment[],
      looks: 0,
    };
    let lengthRetries = 0;
    let shortened = 0;
    for (let step = 0; step < MAX_STEPS; step++) {
      const id = uid('msg');
      // Checked before every call, not only between turns: one step can add several long results.
      if (this.size() > this.room(setup.config) && this.history.messages.length > 1 && shortened < 5) {
        shortened++;
        await this.compact(provider, setup.config, signal, task);
      }
      const { messages } = this.history;
      const expected = this.size();
      let reply;
      try {
        reply = await provider.run({ system: SYSTEM, messages, tools: this.hooks.tools.defs, signal, onText: (d) => turn.checkIn || this.hooks.stream(this.deskId, id, d) });
      } catch (e) {
        if (signal.aborted || !tooLong(e) || messages.length < 2 || shortened >= 5) throw e;
        shortened++;
        this.learned = { model: setup.config.model, room: Math.floor(0.7 * Math.min(namedLimit(e) ?? Infinity, expected)) };
        await this.compact(provider, setup.config, signal, task);
        continue;
      }
      this.count(reply);
      if (!this.warned && reply.usage.input > 1000 && reply.usage.input < expected * 0.4) {
        this.warned = true;
        this.say('error', `This model read only about ${Math.round(reply.usage.input / 1000)} thousand of ${Math.round(expected / 1000)} thousand tokens, so it answers without knowing the rest. If it runs on this computer, raise its context length in Ollama or LM Studio.`);
      }
      if (reply.stop === 'length') {
        if (lengthRetries++ > 0) throw new Error('The model ran out of room twice. Ask for something smaller, or pick a model with a larger output limit.');
        messages.push({ role: 'user', text: 'Your last reply was cut off by the output limit and was discarded. Do it in smaller steps.' });
        continue;
      }
      const last = !reply.message.calls.length;
      const quiet = turn.checkIn && last && reply.message.text.trim().replace(/^\W+|\W+$/g, '') === QUIET;
      if (reply.message.text.trim() && !quiet && (last || !turn.checkIn)) this.say('assistant', reply.message.text.trim(), id);
      if (reply.stop === 'refusal') {
        this.say('error', 'The model declined this request.');
        return;
      }
      messages.push(reply.message);
      this.history.counted = reply.usage.input ? { tokens: reply.usage.input + reply.usage.output, messages: messages.length } : undefined;
      if (last) {
        if (quiet) {
          this.say('event', turn.keep ? 'Looked at it. Nothing needs you.' : 'Checked in: nothing new.');
          if (!changed && !turn.keep && before.history === this.history) {
            messages.length = before.messages;
            this.history.counted = before.counted;
            this.history.memory = before.memory;
          }
        } else if (reply.message.text.trim()) turn.checkIn?.(reply.message.text.trim());
        // Now rather than at the next message, while the provider still has all of it cached.
        if (this.size() > this.room(setup.config)) await this.compact(provider, setup.config, signal);
        return;
      }
      changed ||= reply.message.calls.some((c) => !LOOKS.test(c.name));
      const results = await Promise.all(reply.message.calls.map((c) => this.call(c, ctx)));
      // The user can steer while the AI works: their message joins at the next step.
      const waiting = this.queue.filter((t) => t.attended);
      this.queue = this.queue.filter((t) => !t.attended);
      this.history.external ||= waiting.some((t) => t.external);
      if (waiting.length) turn.checkIn = undefined; // it has become a conversation
      const pictures = ctx.pictures.splice(0);
      const note = [...(pictures.length ? ['The picture from screen_look.'] : []), ...waiting.map((t) => `The user added while you were working:\n${t.text}`)].join('\n\n');
      messages.push({ role: 'tool', results, note: note || undefined, files: [...pictures, ...waiting.flatMap((t) => t.files ?? [])] });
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

  private count({ usage }: Reply) {
    const total = this.hooks.desk(this.deskId).usage;
    total.input += usage.input;
    total.output += usage.output;
    total.cached += usage.cached;
  }

  /**
   * Replace a long history with a summary. The new history starts clean, so nothing refers to removed turns.
   * With `task` it happens in the middle of a turn, which then goes on.
   */
  private async compact(provider: ReturnType<typeof makeProvider>, config: ProviderConfig, signal: AbortSignal, task?: Extract<Message, { role: 'user' }>) {
    this.say('event', 'Summarising the conversation to save room.');
    const old = this.history.messages;
    const summary = (await this.summarise(provider, config, signal)) || 'No summary could be made. Look at the desk_state, and find what was said with chat_search.';
    this.history = { external: this.history.external, messages: [] };
    const words = recent(task ? old.slice(0, old.lastIndexOf(task)) : old);
    const text = `${this.memory()}<summary_of_earlier_conversation>\n${summary}\n</summary_of_earlier_conversation>${words ? `\n\n<last_messages_before_the_summary>\n${words}\n</last_messages_before_the_summary>` : ''}`;
    if (task) {
      // The first task may carry a summary itself, from an earlier round of this same turn.
      const own = task.text.replace(/^[\s\S]*<task_you_are_in_the_middle_of>\n/, '').replace(/^<memory>[\s\S]*?<\/memory>\n*/, '');
      task.text = `${text}\n\nGo on with this. The summary says what is done already, so do not repeat it:\n<task_you_are_in_the_middle_of>\n${own}`;
      this.history.messages = [task];
    } else this.history.messages = [{ role: 'user', text }, { role: 'assistant', text: 'Understood. I have the workspace.', calls: [] }];
    this.save();
  }

  private async summarise(provider: ReturnType<typeof makeProvider>, config: ProviderConfig, signal: AbortSignal): Promise<string> {
    const room = this.room(config);
    const ask = async (messages: Message[], tools: Request['tools']) => {
      const reply = await provider.run({ system: SYSTEM, messages, tools, signal, onText: () => {} });
      this.count(reply);
      return reply;
    };
    // Continuing the conversation reads it from the provider's cache. A last step with many long results may not fit any more.
    if (this.size() < room * 1.25) {
      try {
        const messages: Message[] = [...this.history.messages, { role: 'user', text: COMPACT }];
        for (let step = 0; step < 4; step++) {
          const reply = await ask(messages, this.hooks.tools.defs);
          if (reply.stop === 'end' && reply.message.text.trim()) return reply.message.text.trim();
          if (reply.stop !== 'tools') break;
          const ctx = { deskId: this.deskId, signal, taint: () => {}, tainted: () => this.history.external, attended: false, pictures: [], looks: 0 };
          const results = await Promise.all(reply.message.calls.map((c) => (c.name === 'remember' ? this.call(c, ctx) : { id: c.id, text: 'Only remember works now. Write the summary.', error: true })));
          messages.push(reply.message, { role: 'tool', results });
        }
      } catch (e) {
        if (signal.aborted || !tooLong(e)) throw e;
      }
    }
    for (const share of [1.5, 0.6]) {
      try {
        const reply = await ask([{ role: 'user', text: `<conversation>\n${transcript(this.history.messages, room * share)}\n</conversation>\n\n${COMPACT}` }], []);
        if (reply.stop === 'end' && reply.message.text.trim()) return reply.message.text.trim();
      } catch (e) {
        if (signal.aborted || !tooLong(e)) throw e;
      }
    }
    return '';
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
  if (tooLong(e)) return `This model has too little room for this app. Pick one with a larger context in Settings, or raise the context length in Ollama or LM Studio. (${text})`;
  if (status === 401 || status === 403) return `The AI provider rejected the key. Check it in Settings. (${text})`;
  if (status === 404) return `The AI provider does not know this model. Pick another in Settings. (${text})`;
  if (status === 429) return `The AI provider says you are over its rate or spending limit. (${text})`;
  if (e?.name === 'APIConnectionError' || /ECONNREFUSED|fetch failed|Connection error/i.test(text)) return `Could not reach the AI provider. If it runs on this computer, check that it is started. (${text})`;
  return text;
}
