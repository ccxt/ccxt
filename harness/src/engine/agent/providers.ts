import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { isPicture, type Attachment } from '../../shared/files';
import type { ProviderConfig } from '../../shared/types';

import { CHATGPT, SignInEnded } from './chatgpt';

export interface ToolDef {
  name: string;
  description: string;
  schema: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  args: unknown;
  /** Set when the model's arguments were not valid JSON. */
  invalid?: string;
}

/**
 * One history format for every provider, so a conversation survives a change of model. `raw` keeps what the provider
 * itself sent (thinking blocks, reasoning details), because some models refuse a history with those removed.
 * History is append-only for the same reason, and because it keeps prompt caches valid.
 */
export type Message =
  | { role: 'user'; text: string; files?: Attachment[] }
  | { role: 'assistant'; text: string; calls: ToolCall[]; raw?: { kind: 'anthropic' | 'openai' | 'chatgpt'; baseUrl?: string; model?: string; value: any } }
  | { role: 'tool'; results: { id: string; text: string; error?: boolean }[]; note?: string; files?: Attachment[] };

export interface Reply {
  message: Extract<Message, { role: 'assistant' }>;
  usage: { input: number; output: number; cached: number };
  stop: 'end' | 'tools' | 'length' | 'refusal';
}

export interface Request {
  system: string;
  messages: Message[];
  tools: ToolDef[];
  signal: AbortSignal;
  onText(delta: string): void;
}

export interface ModelInfo {
  id: string;
  name?: string;
  /** Dollars per million tokens. */
  input?: number;
  output?: number;
  context?: number;
  /** ms */
  created?: number;
}

const inText = (f: Attachment) => f.type === 'text/plain';
/** What the user wrote, with text files written into it. Pictures and PDFs go next to it in each provider's own form. */
const withText = (text: string, files?: Attachment[], blind = false) =>
  [
    ...(files ?? []).map((f) => inText(f) ? `<attached_file name="${f.name}">\n${f.data}\n</attached_file>` : f.screen ? (blind ? '[This model cannot open pictures. Go by the words of the result, and do not claim to have seen the screen.]' : '') : blind ? `[The user attached "${f.name}", but this model cannot open ${isPicture(f.type) ? 'pictures' : 'PDFs'}. Tell them, and suggest another model or a text version.]` : ''),
    text,
  ].filter(Boolean).join('\n\n');
const binary = (files?: Attachment[]) => (files ?? []).filter((f) => !inText(f));

/** Only for models a person picks for this app: it needs tools, and an answer while they wait. */
export function readOpenRouter(raw: any[]): ModelInfo[] {
  return raw
    .filter((m) => m.supported_parameters?.includes('tools') && !/:(batch|tee)$/.test(m.id) && Number(m.pricing?.prompt) >= 0 && (m.context_length ?? 0) >= 60_000)
    .map((m) => ({ id: m.id, name: String(m.name ?? m.id), input: Number(m.pricing.prompt) * 1e6, output: Number(m.pricing.completion) * 1e6, context: m.context_length, created: (m.created ?? 0) * 1000 }))
    .sort((a, b) => b.created - a.created);
}

export interface Provider {
  run(request: Request): Promise<Reply>;
  models(): Promise<ModelInfo[]>;
}

/** Presets for the settings page. Anything else that speaks the OpenAI chat format works as "custom". */
export const PRESETS: { id: string; name: string; kind: ProviderConfig['kind']; baseUrl?: string; model: string; keyUrl?: string; local?: boolean }[] = [
  { id: 'anthropic', name: 'Anthropic', kind: 'anthropic', model: 'claude-opus-5-6', keyUrl: 'https://platform.claude.com/settings/keys' },
  { id: 'chatgpt', name: 'ChatGPT subscription', kind: 'chatgpt', model: '' },
  { id: 'openai', name: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-6.3-astra', keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'openrouter', name: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: '', keyUrl: 'https://openrouter.ai/keys' },
  { id: 'deepseek', name: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com', model: '', keyUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'google', name: 'Google Gemini', kind: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: '', keyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'xai', name: 'xAI', kind: 'openai', baseUrl: 'https://api.x.ai/v1', model: '', keyUrl: 'https://console.x.ai' },
  { id: 'ollama', name: 'Ollama (on this computer)', kind: 'openai', baseUrl: 'http://127.0.0.1:11434/v1', model: '', local: true },
  { id: 'lmstudio', name: 'LM Studio (on this computer)', kind: 'openai', baseUrl: 'http://127.0.0.1:1234/v1', model: '', local: true },
  { id: 'custom', name: 'Custom (OpenAI-compatible)', kind: 'openai', baseUrl: '', model: '' },
];

const FALLBACK_MODELS = /^claude-(opus-5|sonnet-5-[56]|fable-5)/;
const NO_ADAPTIVE = /haiku-4|sonnet-4-5|opus-4-5/;

class AnthropicProvider implements Provider {
  private client: Anthropic;

  constructor(private config: ProviderConfig, key: string) {
    // authToken: null stops the SDK from picking up unrelated credentials from the environment.
    this.client = new Anthropic({ apiKey: key, authToken: null, baseURL: config.baseUrl || 'https://api.anthropic.com' });
  }

  async models() {
    const out: ModelInfo[] = [];
    for await (const m of this.client.models.list()) out.push({ id: m.id });
    return out;
  }

  private attached(files?: Attachment[]): Anthropic.Beta.BetaContentBlockParam[] {
    return binary(files).map((f) => isPicture(f.type)
      ? { type: 'image', source: { type: 'base64', media_type: f.type as 'image/png', data: f.data } }
      : { type: 'document', title: f.name, source: { type: 'base64', media_type: 'application/pdf', data: f.data } });
  }

  private convert(messages: Message[]): Anthropic.Beta.BetaMessageParam[] {
    return messages.map((m) => {
      if (m.role === 'user') return { role: 'user', content: m.files?.length ? [...this.attached(m.files), { type: 'text' as const, text: withText(m.text, m.files) }] : m.text };
      if (m.role === 'tool') {
        return {
          role: 'user',
          content: [
            ...m.results.map((r) => ({ type: 'tool_result' as const, tool_use_id: r.id, content: r.text || '(empty)', is_error: r.error })),
            ...this.attached(m.files),
            ...(m.note ? [{ type: 'text' as const, text: withText(m.note, m.files) }] : []),
          ],
        };
      }
      if (m.raw?.kind === 'anthropic') return { role: 'assistant', content: m.raw.value };
      return {
        role: 'assistant',
        content: [
          ...(m.text ? [{ type: 'text' as const, text: m.text }] : []),
          ...m.calls.map((c) => ({ type: 'tool_use' as const, id: c.id, name: c.name, input: (c.args ?? {}) as Record<string, unknown> })),
          ...(!m.text && !m.calls.length ? [{ type: 'text' as const, text: '(no reply)' }] : []),
        ],
      };
    });
  }

  async run(req: Request): Promise<Reply> {
    const { model } = this.config;
    const official = !this.config.baseUrl;
    const adaptive = !NO_ADAPTIVE.test(model);
    const params: Anthropic.Beta.MessageCreateParamsNonStreaming = {
      model,
      max_tokens: adaptive ? 64_000 : 32_000,
      system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
      cache_control: { type: 'ephemeral' },
      messages: this.convert(req.messages),
      tools: req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema as any, eager_input_streaming: official })),
      ...(adaptive ? { thinking: { type: 'adaptive' as const }, output_config: { effort: this.config.effort ?? 'medium' } } : {}),
      // If a safety check declines a request, Anthropic retries it on another model instead of returning nothing.
      ...(official && FALLBACK_MODELS.test(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    };
    for (let attempt = 0; ; attempt++) {
      let shown = false;
      try {
        const stream = this.client.beta.messages.stream(params, { signal: req.signal });
        stream.on('text', (d) => {
          shown = true;
          req.onText(d);
        });
        const m = await stream.finalMessage();
        const text = m.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
        const calls = m.content.flatMap((b) => (b.type === 'tool_use' ? [{ id: b.id, name: b.name, args: b.input }] : []));
        if ((m.stop_reason as string) === 'model_context_window_exceeded') throw Object.assign(new Error('The conversation is too long for this model.'), { code: 'context_length_exceeded' });
        const stop = m.stop_reason === 'tool_use' ? 'tools' : m.stop_reason === 'max_tokens' ? 'length' : m.stop_reason === 'refusal' ? 'refusal' : 'end';
        const cached = m.usage.cache_read_input_tokens ?? 0;
        return {
          message: { role: 'assistant', text, calls: stop === 'tools' ? calls : [], raw: { kind: 'anthropic', value: m.content } },
          usage: { input: m.usage.input_tokens + cached + (m.usage.cache_creation_input_tokens ?? 0), output: m.usage.output_tokens, cached },
          stop,
        };
      } catch (e) {
        // The SDK retries failed requests. What is left is a tool input it could not parse or a dropped stream.
        if (e instanceof Anthropic.APIError || (e as any)?.code || req.signal.aborted || shown || attempt >= 2) throw e;
      }
    }
  }
}

abstract class OpenAIFormat implements Provider {
  /** Set once the model has refused a picture or PDF, so the rest of the turn goes on without them. */
  /** Kept between turns, or every message after a picture would first fail. */
  private static readonly blindModels = new Set<string>();
  protected abstract readonly model: string;
  protected get blind() {
    return OpenAIFormat.blindModels.has(this.model);
  }
  abstract models(): Promise<ModelInfo[]>;
  protected abstract once(req: Request): Promise<Reply>;

  async run(req: Request): Promise<Reply> {
    try {
      return await this.once(req);
    } catch (e: any) {
      const sent = !this.blind && req.messages.some((m) => m.role !== 'assistant' && binary(m.files).length);
      if (!sent || ![400, 404, 415, 422].includes(e?.status)) throw e;
      OpenAIFormat.blindModels.add(this.model);
      try {
        return await this.once(req);
      } catch (again) {
        // It was not the picture.
        OpenAIFormat.blindModels.delete(this.model);
        throw again;
      }
    }
  }
}

const readCall = (id: string, name: string, json: string): ToolCall => {
  try {
    return { id, name, args: JSON.parse(json || '{}') };
  } catch {
    return { id, name, args: {}, invalid: json };
  }
};

class OpenAIProvider extends OpenAIFormat {
  private client: OpenAI;

  protected get model() {
    return `${this.config.baseUrl}|${this.config.model}`;
  }

  constructor(private config: ProviderConfig, key: string) {
    super();
    this.client = new OpenAI({ apiKey: key || 'none', baseURL: config.baseUrl, timeout: 15 * 60_000 });
  }

  async models() {
    const raw: any[] = [];
    for await (const m of this.client.models.list()) raw.push(m);
    if (this.config.baseUrl?.includes('openrouter.ai')) return readOpenRouter(raw);
    return raw.map((m) => ({ id: String(m.id).replace(/^models\//, '') })).sort((a, b) => a.id.localeCompare(b.id));
  }

  private content(text: string, files?: Attachment[]) {
    const full = withText(text, files, this.blind);
    const extra = this.blind ? [] : binary(files);
    if (!extra.length) return full;
    return [
      { type: 'text', text: full },
      ...extra.map((f) => {
        const url = `data:${f.type};base64,${f.data}`;
        return isPicture(f.type) ? { type: 'image_url', image_url: { url } } : { type: 'file', file: { filename: f.name, file_data: url } };
      }),
    ];
  }

  private convert(system: string, messages: Message[]): any[] {
    const out: any[] = [{ role: 'system', content: system }];
    for (const m of messages) {
      if (m.role === 'user') out.push({ role: 'user', content: this.content(m.text, m.files) });
      else if (m.role === 'tool') {
        for (const r of m.results) out.push({ role: 'tool', tool_call_id: r.id, content: r.error ? `Error: ${r.text}` : r.text || '(empty)' });
        if (m.note) out.push({ role: 'user', content: this.content(m.note, m.files) });
      } else {
        out.push({
          role: 'assistant',
          content: m.text || (m.calls.length ? null : '(no reply)'),
          ...(m.calls.length ? { tool_calls: m.calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.invalid ?? JSON.stringify(c.args ?? {}) } })) } : {}),
          ...(m.raw?.kind === 'openai' && m.raw.baseUrl === this.config.baseUrl && (m.raw.model ?? this.config.model) === this.config.model ? m.raw.value : {}),
        });
      }
    }
    return out;
  }

  protected async once(req: Request): Promise<Reply> {
    const stream = await this.client.chat.completions.create(
      {
        model: this.config.model,
        messages: this.convert(req.system, req.messages),
        tools: req.tools.length ? req.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } })) : undefined,
        stream: true,
        stream_options: { include_usage: true },
        ...(this.config.effort ? { reasoning_effort: this.config.effort } : {}),
        // Claude only reuses the unchanged start of a conversation when asked to. Other models do it by themselves.
        ...(this.config.baseUrl?.includes('openrouter.ai') && /^~?anthropic\//.test(this.config.model) ? ({ cache_control: { type: 'ephemeral' } } as object) : {}),
      },
      { signal: req.signal },
    );
    let text = '';
    let finish = '';
    const usage = { input: 0, output: 0, cached: 0 };
    const calls = new Map<number, { id: string; name: string; json: string; extra?: any }>();
    const details: any[] = [];
    let reasoning = '';
    for await (const chunk of stream) {
      if (chunk.usage) {
        usage.input = chunk.usage.prompt_tokens;
        usage.output = chunk.usage.completion_tokens;
        usage.cached = chunk.usage.prompt_tokens_details?.cached_tokens ?? 0;
      }
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      const delta = choice.delta as any;
      if (delta?.content) {
        text += delta.content;
        req.onText(delta.content);
      }
      if (delta?.reasoning_content) reasoning += delta.reasoning_content;
      for (const d of delta?.reasoning_details ?? []) {
        // Pieces of one block share an index and arrive as fragments of text.
        const same = details.find((x) => x.index === d.index && x.type === d.type);
        if (same) for (const k of ['text', 'summary', 'data']) if (d[k]) same[k] = (same[k] ?? '') + d[k];
        if (same && d.signature) same.signature = d.signature;
        if (!same) details.push({ ...d });
      }
      for (const [n, t] of (delta?.tool_calls ?? []).entries()) {
        const index = t.index ?? n;
        const c = calls.get(index) ?? { id: '', name: '', json: '' };
        if (t.id) c.id = t.id;
        if (t.function?.name) c.name = t.function.name;
        if (t.function?.arguments) c.json += t.function.arguments;
        calls.set(index, c);
      }
      if (choice.finish_reason) finish = choice.finish_reason;
    }
    const parsed = [...calls.values()].map((c, i) => readCall(c.id || `call_${Date.now().toString(36)}_${i}`, c.name, c.json));
    const cut = finish === 'length';
    // Some local servers put their thinking into the text itself.
    const visible = text.replace(/<think>[\s\S]*?<\/think>\s*/g, '');
    const raw = { ...(details.length ? { reasoning_details: details } : {}), ...(reasoning ? { reasoning_content: reasoning } : {}) };
    return {
      message: { role: 'assistant', text: visible, calls: cut ? [] : parsed, raw: { kind: 'openai', baseUrl: this.config.baseUrl, model: this.config.model, value: raw } },
      usage,
      stop: cut ? 'length' : parsed.length ? 'tools' : finish === 'content_filter' ? 'refusal' : 'end',
    };
  }
}

/** The user's ChatGPT plan. It takes the Responses format only, keeps nothing, and wants tools grouped under a name. */
class ChatGPTProvider extends OpenAIFormat {
  private client: OpenAI;

  protected get model() {
    return `chatgpt|${this.config.model}`;
  }

  constructor(private config: ProviderConfig, private token: () => Promise<string>, private api: string) {
    super();
    this.client = new OpenAI({ apiKey: token, baseURL: api, timeout: 15 * 60_000, maxRetries: 2 });
  }

  async models() {
    const res = await fetch(`${this.api}/models`, { headers: { authorization: `Bearer ${await this.token()}` }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw Object.assign(new Error((await res.text()).slice(0, 300)), { status: res.status });
    const { models } = await res.json();
    return (models as any[]).filter((m) => m.visibility === 'list').map((m) => ({ id: String(m.slug), name: String(m.display_name ?? m.slug) }));
  }

  private user(text: string, files?: Attachment[]) {
    return {
      role: 'user',
      content: [
        { type: 'input_text', text: withText(text, files, this.blind) },
        ...(this.blind ? [] : binary(files)).map((f) => {
          const url = `data:${f.type};base64,${f.data}`;
          return isPicture(f.type) ? { type: 'input_image', image_url: url, detail: 'auto' } : { type: 'input_file', filename: f.name, file_data: url };
        }),
      ],
    };
  }

  private convert(messages: Message[]): any[] {
    return messages.flatMap((m): any[] => {
      if (m.role === 'user') return [this.user(m.text, m.files)];
      if (m.role === 'tool') return [...m.results.map((r) => ({ type: 'function_call_output', call_id: r.id, output: r.error ? `Error: ${r.text}` : r.text || '(empty)' })), ...(m.note ? [this.user(m.note, m.files)] : [])];
      if (m.raw?.kind === 'chatgpt' && m.raw.model === this.config.model && m.raw.value.length) return m.raw.value;
      return [
        ...(m.text || !m.calls.length ? [{ role: 'assistant', content: m.text || '(no reply)' }] : []),
        ...m.calls.map((c) => ({ type: 'function_call', call_id: c.id, namespace: 'desk', name: c.name, arguments: c.invalid ?? JSON.stringify(c.args ?? {}) })),
      ];
    });
  }

  protected async once(req: Request): Promise<Reply> {
    const stream = await this.client.responses.create(
      {
        model: this.config.model,
        instructions: req.system,
        input: this.convert(req.messages),
        ...(req.tools.length ? { tools: [{ type: 'namespace' as const, name: 'desk', description: 'The tools of this trading desk', tools: req.tools.map((t) => ({ type: 'function' as const, name: t.name, description: t.description, parameters: t.schema, strict: false })) }] } : {}),
        ...(this.config.effort ? { reasoning: { effort: this.config.effort } } : {}),
        include: ['reasoning.encrypted_content'], // nothing is stored there, so the thinking has to travel with the history
        store: false,
        stream: true,
      },
      { signal: req.signal },
    );
    let end: any;
    let failed: any;
    const items: any[] = [];
    for await (const event of stream as AsyncIterable<any>) {
      if (event.type === 'response.output_text.delta') req.onText(event.delta);
      else if (event.type === 'response.output_item.done') items[event.output_index] = event.item;
      else if (event.type === 'response.completed' || event.type === 'response.incomplete') end = event.response;
      else if (event.type === 'response.failed') failed = event.response.error ?? {};
      else if (event.type === 'error') failed = event;
    }
    if (failed) throw Object.assign(new Error(failed.message ?? failed.code ?? 'The answer failed'), { code: failed.code });
    if (!end) throw new Error('The answer stopped before it was complete. Try again.');
    const output = items.filter(Boolean).length ? items.filter(Boolean) : (end.output ?? []);
    const parts = output.flatMap((i: any) => (i.type === 'message' ? i.content : []));
    const calls = output.filter((i: any) => i.type === 'function_call').map((i: any) => readCall(i.call_id, i.name, i.arguments));
    const why = end.incomplete_details?.reason;
    const refused = parts.find((p: any) => p.type === 'refusal');
    const cut = Boolean(end.status === 'incomplete' && why !== 'content_filter');
    // Items are sent back as they came, without the ids of a store that does not keep them.
    const value = cut ? [] : output.map(({ status, id, ...i }: any) => (i.type === 'reasoning' ? { id, ...i } : i));
    return {
      message: { role: 'assistant', text: parts.map((p: any) => p.text ?? p.refusal ?? '').join(''), calls: cut ? [] : calls, raw: { kind: 'chatgpt', model: this.config.model, value } },
      usage: { input: end.usage?.input_tokens ?? 0, output: end.usage?.output_tokens ?? 0, cached: end.usage?.input_tokens_details?.cached_tokens ?? 0 },
      stop: cut ? 'length' : why === 'content_filter' || refused ? 'refusal' : calls.length ? 'tools' : 'end',
    };
  }
}

export type Key = string | (() => Promise<string>);
export const makeProvider = (config: ProviderConfig, key: Key, chatgptApi = CHATGPT.api): Provider =>
  config.kind === 'chatgpt' ? new ChatGPTProvider(config, typeof key === 'function' ? key : () => Promise.reject(new SignInEnded()), chatgptApi) : config.kind === 'anthropic' ? new AnthropicProvider(config, key as string) : new OpenAIProvider(config, key as string);
