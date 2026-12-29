import { safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { Secrets } from '../shared/types';

/**
 * Keys are encrypted by the operating system: Keychain on macOS, DPAPI on Windows, the desktop keyring on Linux.
 * If a Linux desktop has no keyring, Electron would fall back to a fixed password, which protects nothing. In that
 * case keys stay in memory for this session and the user is told.
 */
export class Vault {
  private data: Secrets = {};
  persistent = false;
  problem?: string;

  constructor(private file: string) {}

  async open() {
    const available = await safeStorage.isAsyncEncryptionAvailable();
    const weak = process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text';
    this.persistent = available && !weak;
    if (!this.persistent) this.problem = 'This computer has no system keyring, so keys are kept in memory and you will need to enter them again next time.';
    if (!fs.existsSync(this.file)) return;
    if (!this.persistent) {
      this.problem = 'The system keyring that protects your saved keys is not available, so they could not be read. They are still stored.';
      return;
    }
    try {
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(fs.readFileSync(this.file));
      this.data = JSON.parse(result);
      if (shouldReEncrypt) await this.save();
    } catch {
      const aside = `${this.file}.unreadable-${Date.now()}`;
      fs.renameSync(this.file, aside);
      this.problem = `Saved keys could not be decrypted, so please enter them again. The old file was kept as ${path.basename(aside)}.`;
    }
  }

  all(): Secrets {
    return structuredClone(this.data);
  }

  async set(name: string, values: Record<string, string> | undefined) {
    if (values) this.data[name] = values;
    else delete this.data[name];
    await this.save();
  }

  private async save() {
    if (!this.persistent) return;
    const temp = `${this.file}.tmp`;
    fs.writeFileSync(temp, await safeStorage.encryptStringAsync(JSON.stringify(this.data)), { mode: 0o600 });
    fs.renameSync(temp, this.file);
  }
}
