import type { MemoryKind, MemoryView } from '../shared/types';
import type { Store } from './store';

/** Two short text files the user can open and edit. They are sent to the AI in full, so they stay small. */
const FILES: Record<MemoryKind, { file: string; title: string; limit: number }> = {
  you: { file: 'memory/about-you.md', title: 'About the user', limit: 4000 },
  lessons: { file: 'memory/lessons.md', title: 'Lessons from earlier work', limit: 8000 },
};
/** Written in a chat that had read outside text. Until the user confirms it, only chats that have read some too get to see it. */
const UNSURE = '(not confirmed) ';
const entry = (line: string) => line.replace(/^\s*[-*]\s+/, '').trim();
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export class Memory {
  constructor(private store: Store, private changed: () => void) {
    // Earlier versions kept one list, about the user only.
    const old = store.readText('notes.md');
    if (old !== undefined && store.readText(FILES.you.file) === undefined) {
      store.writeText(FILES.you.file, old);
      store.remove('notes.md');
    }
  }

  private lines(kind: MemoryKind) {
    return (this.store.readText(FILES[kind].file) ?? '').split('\n').filter((l) => l.trim());
  }

  private write(kind: MemoryKind, lines: string[]) {
    this.store.writeText(FILES[kind].file, lines.length ? `${lines.join('\n')}\n` : '');
    this.changed();
  }

  /** What a chat is given to read. */
  text(outside: boolean): string {
    return (Object.keys(FILES) as MemoryKind[]).flatMap((kind) => {
      const lines = this.lines(kind).filter((l) => outside || !entry(l).startsWith(UNSURE));
      return lines.length ? [`${FILES[kind].title}:\n${lines.join('\n')}`] : [];
    }).join('\n\n');
  }

  /** `outside`: the chat has read text by strangers, who may be the ones asking for this. */
  change(kind: MemoryKind, change: { add?: string; remove?: string }, outside: boolean): string {
    const lines = this.lines(kind);
    const add = change.add && oneLine(change.add);
    let note = '';
    if (change.remove) {
      const hits = lines.flatMap((l, i) => (l.includes(change.remove!) ? [i] : []));
      if (hits.length !== 1) throw new Error(`${hits.length ? `${hits.length} entries contain` : 'No entry contains'} "${change.remove}". Give a part that only one entry has.`);
      // Nothing a stranger wrote may take away or replace what the user stands behind.
      if (outside && !entry(lines[hits[0]]).startsWith(UNSURE)) {
        if (!add) throw new Error('This chat has read outside text, so it cannot remove this. The user can, in Settings, Memory.');
        note = ' The old entry stays until the user removes it.';
      } else lines.splice(hits[0], 1);
    }
    if (add) {
      const dated = kind === 'lessons' && !/^\d{4}-/.test(add) ? `${new Date().toISOString().slice(0, 10)}: ${add}` : add;
      const plain = dated.startsWith(UNSURE) ? dated.slice(UNSURE.length) : dated;
      if (lines.some((l) => entry(l).replace(UNSURE, '') === plain)) return 'That is saved already.';
      lines.push(`- ${outside ? UNSURE : ''}${plain}`);
      const size = lines.join('\n').length;
      if (size > FILES[kind].limit) throw new Error(`Not saved: this list may hold ${FILES[kind].limit} characters and would have ${size}. First merge or remove entries. It holds:\n${lines.slice(0, -1).join('\n')}`);
    }
    this.write(kind, lines);
    return add && outside ? `Saved, but this chat has read outside text, so other chats only get it once the user confirms it in Settings, Memory.${note}` : 'Saved.';
  }

  view(): MemoryView {
    const all = (Object.keys(FILES) as MemoryKind[]).map((kind) => ({ kind, lines: this.lines(kind) }));
    const sure = (kind: MemoryKind) => all.find((a) => a.kind === kind)!.lines.filter((l) => !entry(l).startsWith(UNSURE)).join('\n');
    return {
      you: sure('you'), lessons: sure('lessons'), limits: { you: FILES.you.limit, lessons: FILES.lessons.limit },
      unsure: all.flatMap(({ kind, lines }) => lines.filter((l) => entry(l).startsWith(UNSURE)).map((l) => ({ kind, text: entry(l).slice(UNSURE.length) }))),
    };
  }

  /** The user's own edit. What still waits for a yes is not in the text they saw, so it is kept. */
  save(kind: MemoryKind, text: string) {
    const { limit } = FILES[kind];
    if (text.length > limit) throw new Error(`This is ${text.length} characters long. ${limit} is the most, because the AI reads all of it in every chat.`);
    this.write(kind, [...text.split('\n').map((l) => l.trimEnd()).filter(Boolean), ...this.lines(kind).filter((l) => entry(l).startsWith(UNSURE))]);
  }

  decide(kind: MemoryKind, text: string, keep: boolean) {
    this.write(kind, this.lines(kind).flatMap((l) => (entry(l) !== UNSURE + text ? [l] : keep ? [`- ${text}`] : [])));
  }
}
