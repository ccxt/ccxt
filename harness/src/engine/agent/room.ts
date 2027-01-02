import { isPicture } from '../../shared/files';
import type { Message } from './providers';

/** Roughly how many tokens a message takes. Only used for what was added since the provider last counted for us. */
export function sizeOf(m: Message): number {
  const files = m.role === 'assistant' ? 0 : (m.files ?? []).reduce((n, f) => n + (f.type === 'text/plain' ? f.data.length / 3.5 : isPicture(f.type) ? 1600 : f.data.length / 15), 0);
  const text = m.role === 'user' ? m.text.length : m.role === 'tool' ? m.results.reduce((n, r) => n + r.text.length, m.note?.length ?? 0) : m.text.length + JSON.stringify(m.calls).length;
  return Math.ceil(text / 3.5 + files);
}

/** Every provider words this differently, and most have no code for it. */
export function tooLong(e: any): boolean {
  if (/context_length|context_window/.test(String(e?.code ?? e?.error?.code ?? ''))) return true;
  if (e?.status && ![400, 413, 422, 500].includes(e.status)) return false;
  return /context.{0,24}(length|window|size|limit)|(prompt|input|request|conversation|messages?)\b.{0,40}\btoo (long|large)|maximum.{0,30}tokens|too many (input )?tokens/i.test(String(e?.message ?? ''));
}

/** The size the model named in its refusal, such as "maximum context length is 32768 tokens". */
export function namedLimit(e: any): number | undefined {
  const text = String(e?.message ?? '').replace(/(\d),(?=\d{3})/g, '$1');
  const found = /(?:maximum|max|limit|window|size|length|>)\D{0,30}?(\d{4,7})/i.exec(text);
  return found ? Number(found[1]) : undefined;
}

const clip = (text: string, n: number) => (text.length > n ? `${text.slice(0, Math.ceil(n * 0.7))}\n[…]\n${text.slice(-Math.floor(n * 0.3))}` : text);
const plain = (text: string) => text.replace(/\n*<desk_state>[\s\S]*?<\/desk_state>/g, '').replace(/<memory>[\s\S]*?<\/memory>\n*/g, '').trim();

/** The conversation as one text of at most `room` characters: long results are cut first, then the middle is left out. */
export function transcript(messages: Message[], room: number): string {
  const lines = messages.map((m) =>
    m.role === 'user' ? `USER: ${clip(plain(m.text), 6000)}`
      : m.role === 'tool' ? [...m.results.map((r) => `RESULT: ${clip(r.text, 800)}`), ...(m.note ? [`USER: ${clip(m.note, 6000)}`] : [])].join('\n')
        : [m.text && `YOU: ${clip(m.text, 4000)}`, ...m.calls.map((c) => `YOU CALLED ${c.name}: ${clip(JSON.stringify(c.args ?? {}), 800)}`)].filter(Boolean).join('\n'));
  return clip(lines.join('\n\n'), Math.floor(room * 0.98));
}

/** The end of the conversation in the words that were used, because a summary loses them. */
export function recent(messages: Message[], room = 6000): string {
  const out: string[] = [];
  for (const m of [...messages].reverse()) {
    const line = m.role === 'user' && !/^\s*<(event|summary_of)/.test(plain(m.text)) ? `User: ${clip(plain(m.text), 2500)}` : m.role === 'tool' ? m.note && clip(m.note, 2500) : m.role === 'assistant' && m.text.trim() ? `You: ${clip(m.text.trim(), 1500)}` : undefined;
    if (!line) continue;
    room -= line.length;
    if (room < 0) break;
    out.unshift(line);
  }
  return out.join('\n\n');
}
