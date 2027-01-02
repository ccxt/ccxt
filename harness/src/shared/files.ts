/** Something the user gave the AI with a message. `data` is text for text files, base64 for pictures and PDFs. */
export interface Attachment {
  name: string;
  type: string;
  data: string;
  /** A picture of the app's own window, which the AI asked for. */
  screen?: boolean;
}

export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 5_000_000;
/** About 40,000 tokens. A longer table is better read by a strategy or cut down first. */
export const MAX_TEXT = 120_000;

export const isPicture = (type: string) => /^image\/(png|jpeg|webp|gif)$/.test(type);
export const isPdf = (type: string) => type === 'application/pdf';

/** The engine checks again what the window already checked. */
export function readFiles(raw: unknown): Attachment[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > MAX_FILES) throw new Error(`Attach at most ${MAX_FILES} files at a time.`);
  return raw.map((f) => {
    const name = String(f?.name ?? 'file').replace(/[\r\n"<>]/g, ' ').slice(0, 120);
    const type = String(f?.type ?? '');
    const data = String(f?.data ?? '');
    if (isPicture(type) || isPdf(type)) {
      if (!/^[A-Za-z0-9+/]+=*$/.test(data) || data.length > MAX_FILE_BYTES * 1.4) throw new Error(`"${name}" could not be read, or is too large.`);
      return { name, type, data };
    }
    return { name, type: 'text/plain', data: data.length > MAX_TEXT ? `${data.slice(0, MAX_TEXT)}\n[cut off here: the file has ${data.length} characters and only the first ${MAX_TEXT} are shown]` : data };
  });
}
