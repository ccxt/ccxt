// Readers for the environment variables of config.ts and alerts/config.ts: a value that is set
// but not valid fails at start-up, with the variable's name

export type Env = Record<string, string | undefined>;

export function int (env: Env, name: string, fallback: number, min = 0): number {
    const raw = env[name];
    if (raw === undefined || raw.trim () === '') {
        return fallback;
    }
    const value = Number (raw);
    if (!Number.isFinite (value) || value < min) {
        throw new Error (name + ' must be a number >= ' + min + ', got ' + JSON.stringify (raw));
    }
    return Math.floor (value);
}

export function onOff (env: Env, name: string, fallback: boolean): boolean {
    const raw = (env[name] ?? '').trim ().toLowerCase ();
    if (raw === '') {
        return fallback;
    }
    if ([ 'on', 'true', '1', 'yes' ].includes (raw)) {
        return true;
    }
    if ([ 'off', 'false', '0', 'no' ].includes (raw)) {
        return false;
    }
    throw new Error (name + ' must be "on" or "off", got ' + JSON.stringify (env[name]));
}
