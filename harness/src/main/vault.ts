import { safeStorage } from 'electron';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Secrets } from '../shared/types';

interface Sealed {
  v: 2;
  /** The file key, encrypted by the operating system. */
  key: string;
  iv: string;
  tag: string;
  data: string;
}

/**
 * Keys are encrypted by the operating system: Keychain on macOS, DPAPI on Windows, the desktop keyring on Linux.
 * macOS can ask for the user's password every time an app reaches into the Keychain. So the system only protects one
 * random file key, which is read once when the app starts, and not at all while nothing has been saved.
 * If a Linux desktop has no keyring, Electron would fall back to a fixed password, which protects nothing. In that
 * case keys stay in memory for this session and the user is told.
 */
export class Vault {
  private data: Secrets = {};
  private key?: { plain: Buffer; wrapped: string };
  /** There are saved keys that could not be opened this time. They must not be overwritten. */
  private locked = false;
  private writing: Promise<void> = Promise.resolve();
  persistent = true;
  problem?: string;

  constructor(private file: string) {}

  /** Whether opening will reach into the system's key store, which may show a password prompt. */
  get saved() {
    return fs.existsSync(this.file);
  }

  /** Where the engine may keep the limits of accounts. While the saved keys are locked, writing would set them aside. */
  get limits() {
    return this.locked ? 'locked' : this.persistent ? 'vault' : 'file';
  }

  async open() {
    // On macOS this question alone can bring up the password prompt, and the answer is always yes.
    if (process.platform !== 'darwin') {
      const weak = process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text';
      this.persistent = (await safeStorage.isAsyncEncryptionAvailable()) && !weak;
    }
    if (!this.persistent) this.problem = 'This computer has no system keyring, so keys are kept in memory and you will need to enter them again next time.';
    if (!this.saved) return;
    if (!this.persistent) {
      this.locked = true;
      this.problem = 'The system keyring that protects your saved keys is not available, so they could not be read. They are still stored.';
      return;
    }
    const raw = fs.readFileSync(this.file);
    try {
      if (raw[0] === 0x7b) {
        const sealed: Sealed = JSON.parse(raw.toString());
        const { result } = await safeStorage.decryptStringAsync(Buffer.from(sealed.key, 'base64'));
        const plain = Buffer.from(result, 'base64');
        const open = createDecipheriv('aes-256-gcm', plain, Buffer.from(sealed.iv, 'base64'));
        open.setAuthTag(Buffer.from(sealed.tag, 'base64'));
        this.data = JSON.parse(Buffer.concat([open.update(Buffer.from(sealed.data, 'base64')), open.final()]).toString());
        this.key = { plain, wrapped: sealed.key };
      } else {
        // Files from the first version were encrypted by the system as a whole.
        this.data = JSON.parse((await safeStorage.decryptStringAsync(raw)).result);
        await this.save();
      }
    } catch {
      this.locked = true;
      this.problem = process.platform === 'darwin'
        ? 'Your saved keys could not be opened, because macOS did not give access to the Keychain. They are still stored. Quit the app, open it again and choose Always Allow.'
        : 'Your saved keys could not be opened. They are still stored. Restart the app to try again, or enter the keys again.';
    }
  }

  all(): Secrets {
    return structuredClone(this.data);
  }

  async set(name: string, values: Record<string, string> | undefined) {
    if (values) this.data[name] = values;
    else delete this.data[name];
    this.writing = this.writing.catch(() => {}).then(() => this.save());
    await this.writing;
  }

  private async save() {
    if (!this.persistent) return;
    if (!this.key) {
      const plain = randomBytes(32);
      this.key = { plain, wrapped: (await safeStorage.encryptStringAsync(plain.toString('base64'))).toString('base64') };
    }
    const iv = randomBytes(12);
    const seal = createCipheriv('aes-256-gcm', this.key.plain, iv);
    const data = Buffer.concat([seal.update(JSON.stringify(this.data)), seal.final()]);
    const sealed: Sealed = { v: 2, key: this.key.wrapped, iv: iv.toString('base64'), tag: seal.getAuthTag().toString('base64'), data: data.toString('base64') };
    if (this.locked) {
      const aside = `${this.file}.locked-${Date.now()}`;
      fs.renameSync(this.file, aside);
      this.locked = false;
      this.problem = `The keys that could not be opened were kept as ${path.basename(aside)}. Enter the ones you still need again.`;
    }
    const temp = `${this.file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(sealed), { mode: 0o600 });
    fs.renameSync(temp, this.file);
  }
}
