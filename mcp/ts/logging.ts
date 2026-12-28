// stdout is the JSON-RPC channel in a stdio MCP server — anything else written to it
// corrupts the framing. This module must be imported before any other module so that
// stray console.* calls from ccxt or transitive dependencies can never reach stdout.

/* eslint-disable no-console */

export type LogLevel = 'debug' | 'info' | 'warning' | 'error';

let redactor: (text: string) => string = (text) => text;
let stderrBroken = false;

// When a stdio host disconnects abruptly, the stderr pipe closes and subsequent writes
// emit EPIPE. Without an error listener and broken-pipe guard, stderr EPIPE turns into
// an uncaughtException whose handler logs back to stderr in an infinite 100% CPU loop.
process.stderr.on ('error', () => {
    stderrBroken = true;
});
process.stderr.on ('close', () => {
    stderrBroken = true;
});

function safeStderrWrite (text: string): void {
    if (stderrBroken || !process.stderr.writable || process.stderr.destroyed) {
        return;
    }
    try {
        process.stderr.write (text, (err) => {
            if (err) {
                stderrBroken = true;
            }
        });
    } catch (e) {
        stderrBroken = true;
    }
}

// stray library output (ccxt included) could carry secret material, so the reroute also
// runs every line through the redactor once it is wired up
const stderrWrite = (...args: any[]) => {
    const line = args.map ((arg) => ((typeof arg === 'string') ? arg : safeStringify (arg))).join (' ');
    safeStderrWrite (redactor (line) + '\n');
};

console.log = stderrWrite;
console.info = stderrWrite;
console.debug = stderrWrite;
console.warn = stderrWrite;
console.error = stderrWrite;

export function setLogRedactor (fn: (text: string) => string): void {
    redactor = fn;
}

export function log (level: LogLevel, message: string, data?: any): void {
    const line = data === undefined ? message : message + ' ' + safeStringify (data);
    safeStderrWrite ('[ccxt-mcp] [' + level + '] ' + redactor (line) + '\n');
}

function safeStringify (value: any): string {
    try {
        return JSON.stringify (value, (k, v) => ((v === undefined) ? null : v));
    } catch (e) {
        return String (value);
    }
}
