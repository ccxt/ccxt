import fs from 'node:fs';
import path from 'node:path';

/** Everything the app remembers is a plain file in one folder, so a person or an agent can read and edit it. */
export class Store {
  constructor(readonly dir: string) {
    for (const sub of ['', 'chats', 'panels', 'strategies', 'playbooks', 'recordings', 'memory', 'hooks', 'logs', 'journal']) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  }

  file(name: string) {
    const full = path.resolve(this.dir, name);
    if (full !== this.dir && !full.startsWith(this.dir + path.sep)) throw new Error('path outside the data folder');
    return full;
  }

  readText(name: string): string | undefined {
    try {
      return fs.readFileSync(this.file(name), 'utf8');
    } catch (e: any) {
      if (e.code === 'ENOENT') return undefined;
      throw e;
    }
  }

  read<T>(name: string, fallback: T): T {
    const text = this.readText(name);
    if (text === undefined) return fallback;
    try {
      return JSON.parse(text);
    } catch {
      // Keep the damaged file for the user instead of silently overwriting it.
      fs.renameSync(this.file(name), this.file(`${name}.damaged-${Date.now()}`));
      return fallback;
    }
  }

  /** Write to a temporary file, then rename, so a crash never leaves half a file. */
  writeText(name: string, text: string) {
    const target = this.file(name);
    const temp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(temp, text, { mode: 0o600 });
    fs.renameSync(temp, target);
  }

  write(name: string, value: unknown) {
    this.writeText(name, JSON.stringify(value, null, 1));
  }

  append(name: string, value: unknown) {
    fs.appendFileSync(this.file(name), JSON.stringify(value) + '\n', { mode: 0o600 });
  }

  readLines<T>(name: string, last = Infinity): T[] {
    const lines = (this.readText(name) ?? '').split('\n').filter(Boolean);
    return lines.slice(last === Infinity ? 0 : -last).flatMap((line) => {
      try {
        return [JSON.parse(line) as T];
      } catch {
        return [];
      }
    });
  }

  list(dir: string) {
    return fs.readdirSync(this.file(dir));
  }

  rename(from: string, to: string) {
    fs.renameSync(this.file(from), this.file(to));
  }

  remove(name: string) {
    fs.rmSync(this.file(name), { force: true });
  }
}

export const uid = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
