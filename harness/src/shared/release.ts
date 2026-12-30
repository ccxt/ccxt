/** From release.json, fixed into the app when it is built, so nothing on the user's computer can point it at another source. */
export interface ReleaseConfig {
  feed: string;
  /** Ed25519 public key, base64 SPKI. The private half never leaves the computer that makes releases. */
  publicKey: string;
  /** Where the daily count goes, for users who said yes. */
  usage: { url: string; key: string } | null;
}
declare const RELEASE: ReleaseConfig | undefined;
declare const APP_VERSION: string | undefined;

export const release: ReleaseConfig = typeof RELEASE === 'undefined' ? { feed: '', publicKey: '', usage: null } : RELEASE;
export const version = typeof APP_VERSION === 'undefined' ? '0.0.0' : APP_VERSION;

export interface UpdateFile { url: string; sha256: string; size: number }
export interface Manifest { version: string; date: string; notes: string; page: string; files: Record<string, UpdateFile> }

/** What the window shows about updates. */
export interface UpdateState {
  phase: 'off' | 'current' | 'checking' | 'downloading' | 'ready' | 'manual' | 'failed';
  auto: boolean;
  version?: string;
  notes?: string;
  page?: string;
  percent?: number;
  checked?: number;
  /** Why it is off, failed, or has to be done by hand. */
  text?: string;
}

export function newer(a: string, b: string) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
