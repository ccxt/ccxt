import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { Client } from '@modelcontextprotocol/client';

const here = path.dirname (fileURLToPath (import.meta.url));
const serverEntry = path.resolve (here, '..', '..', 'js', 'server.js');
const skip = !fs.existsSync (serverEntry) ? 'run npm run build first' : false;

function buildCleanEnv (): { dir: string, env: Record<string, string> } {
    const dir = fs.mkdtempSync (path.join (os.tmpdir (), 'ccxt-mcp-stdio-'));
    const emptyConfig = path.join (dir, 'config.json');
    fs.writeFileSync (emptyConfig, '{}', { 'mode': 0o600 });
    const cleanEnv: Record<string, string> = {};
    for (const [ key, value ] of Object.entries (process.env)) {
        // strip any ambient exchange credentials so the test is deterministic
        if (value !== undefined && !/APIKEY|SECRET|PASSWORD|PRIVATEKEY|CCXT_MCP/.test (key)) {
            cleanEnv[key] = value;
        }
    }
    return { dir, 'env': { ...cleanEnv, 'CCXT_MCP_CONFIG': emptyConfig } };
}

function spawnCompiledServer (env: Record<string, string>): Promise<ReturnType<typeof spawn>> {
    return new Promise ((resolve, reject) => {
        const child = spawn (process.execPath, [ serverEntry ], {
            'stdio': [ 'pipe', 'pipe', 'pipe' ],
            env,
        });
        let stderr = '';
        const cleanup = () => {
            clearTimeout (startupTimeout);
            child.stderr?.off ('data', onData);
            child.off ('exit', onEarlyExit);
            child.off ('error', onError);
        };
        const startupTimeout = setTimeout (() => {
            cleanup ();
            child.kill ('SIGKILL');
            reject (new Error ('server did not start in time; stderr=' + stderr));
        }, 5000);
        const onData = (chunk: Buffer) => {
            stderr += chunk.toString ();
            if (stderr.includes ('serving over stdio')) {
                cleanup ();
                resolve (child);
            }
        };
        const onEarlyExit = (code: number | null, signal: NodeJS.Signals | null) => {
            cleanup ();
            reject (new Error ('server exited before ready (code=' + code + ', signal=' + signal + '); stderr=' + stderr));
        };
        const onError = (error: Error) => {
            cleanup ();
            reject (error);
        };
        child.stderr?.on ('data', onData);
        child.once ('exit', onEarlyExit);
        child.once ('error', onError);
    });
}

function waitForStdoutLine (child: ReturnType<typeof spawn>, timeoutMs = 4000): Promise<string> {
    return new Promise ((resolve, reject) => {
        let buffer = '';
        const cleanup = () => {
            clearTimeout (timer);
            child.stdout?.off ('data', onData);
            child.off ('exit', onExit);
        };
        const timer = setTimeout (() => {
            cleanup ();
            reject (new Error ('timed out waiting for stdout JSON-RPC line'));
        }, timeoutMs);
        const onData = (chunk: Buffer) => {
            buffer += chunk.toString ();
            const newline = buffer.indexOf ('\n');
            if (newline !== -1) {
                cleanup ();
                resolve (buffer.slice (0, newline));
            }
        };
        const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
            cleanup ();
            reject (new Error ('server exited before responding (code=' + code + ', signal=' + signal + ')'));
        };
        child.stdout?.on ('data', onData);
        child.once ('exit', onExit);
    });
}

function destroyAndWaitClosed (stream: NodeJS.ReadableStream & { destroyed?: boolean, destroy?: () => void } | null | undefined, timeoutMs = 2000): Promise<void> {
    return new Promise ((resolve, reject) => {
        if (!stream) {
            resolve ();
            return;
        }
        const closed = (stream as any).closed === true;
        if (closed) {
            resolve ();
            return;
        }
        const timer = setTimeout (() => {
            reject (new Error ('timed out waiting for stdio stream close'));
        }, timeoutMs);
        stream.once ('close', () => {
            clearTimeout (timer);
            resolve ();
        });
        stream.destroy?.();
    });
}

function waitForExit (child: ReturnType<typeof spawn>, timeoutMs = 4000): Promise<{ code: number | null, signal: NodeJS.Signals | null }> {
    return new Promise ((resolve, reject) => {
        if (child.exitCode !== null || child.signalCode !== null) {
            resolve ({ 'code': child.exitCode, 'signal': child.signalCode });
            return;
        }
        const timer = setTimeout (() => {
            child.kill ('SIGKILL');
            reject (new Error ('server did not exit within ' + timeoutMs + 'ms'));
        }, timeoutMs);
        child.once ('exit', (code, signal) => {
            clearTimeout (timer);
            resolve ({ code, signal });
        });
    });
}

// spawns the COMPILED server over real stdio: proves the build output starts, speaks the
// protocol, and that nothing corrupts the stdout JSON-RPC channel end to end
test ('compiled server initializes and lists tools over real stdio', { skip }, async () => {
    const { dir, env } = buildCleanEnv ();
    const transport = new StdioClientTransport ({
        'command': process.execPath,
        'args': [ serverEntry ],
        env,
    });
    const client = new Client ({ 'name': 'stdio-test', 'version': '0.0.1' });
    try {
        await client.connect (transport);
        const tools = await client.listTools ();
        const names = tools.tools.map ((tool: any) => tool.name);
        assert.ok (names.includes ('list_exchanges'));
        assert.ok (names.includes ('get_safety_status'));
        // tools are listed by default even with no account (they return an actionable
        // "configure an account" error at call time; execution stays gated at the handler)
        assert.ok (names.includes ('create_order'));
        assert.ok (names.includes ('withdraw'));
        // instructions ship with the initialize result
        assert.ok (String (client.getInstructions ()).includes ('docs.ccxt.com'));
    } finally {
        await client.close ();
        fs.rmSync (dir, { 'recursive': true, 'force': true });
    }
});

// Regression test: when a host (IDE, CLI, SSH bridge) disconnects abruptly, stderr closes
// alongside stdin/stdout. Logging the shutdown message to broken stderr must not emit an
// unhandled EPIPE that loops back through uncaughtException at 100% CPU.
test ('compiled server exits cleanly when all stdio pipes are destroyed abruptly', { skip }, async () => {
    const { dir, env } = buildCleanEnv ();
    let child: ReturnType<typeof spawn> | undefined;
    try {
        child = await spawnCompiledServer (env);
        child.stderr?.destroy ();
        child.stdout?.destroy ();
        child.stdin?.destroy ();
        const { code, signal } = await waitForExit (child);
        assert.equal (code, 0);
        assert.equal (signal, null);
    } finally {
        if (child && child.exitCode === null && child.signalCode === null) {
            child.kill ('SIGKILL');
        }
        fs.rmSync (dir, { 'recursive': true, 'force': true });
    }
});

// Regression test: if stdout and stderr break mid-session while stdin is still open and a
// response is written, the broken stdout pipe should still trigger a clean shutdown.
test ('compiled server exits cleanly when stdout and stderr pipes break mid-session', { skip }, async () => {
    const { dir, env } = buildCleanEnv ();
    let child: ReturnType<typeof spawn> | undefined;
    try {
        child = await spawnCompiledServer (env);
        const initResponsePromise = waitForStdoutLine (child);
        child.stdin?.write (JSON.stringify ({
            'jsonrpc': '2.0',
            'id': 1,
            'method': 'initialize',
            'params': { 'protocolVersion': '2025-03-26', 'capabilities': {}, 'clientInfo': { 'name': 'epipe-test', 'version': '0.0.1' } },
        }) + '\n');
        const initResponse = JSON.parse (await initResponsePromise);
        assert.equal (initResponse.id, 1);
        assert.equal (initResponse.result?.serverInfo?.name, 'ccxt-mcp');
        child.stdin?.write (JSON.stringify ({
            'jsonrpc': '2.0',
            'method': 'notifications/initialized',
        }) + '\n');
        await Promise.all ([
            destroyAndWaitClosed (child.stderr),
            destroyAndWaitClosed (child.stdout),
        ]);
        child.stdin?.write (JSON.stringify ({
            'jsonrpc': '2.0',
            'id': 2,
            'method': 'ping',
        }) + '\n');
        const { code, signal } = await waitForExit (child);
        assert.equal (code, 0);
        assert.equal (signal, null);
    } finally {
        if (child && child.exitCode === null && child.signalCode === null) {
            child.kill ('SIGKILL');
        }
        fs.rmSync (dir, { 'recursive': true, 'force': true });
    }
});

test ('compiled server exits cleanly on SIGHUP with stderr pipe destroyed', { 'skip': skip || (process.platform === 'win32' ? 'POSIX SIGHUP only' : false) }, async () => {
    const { dir, env } = buildCleanEnv ();
    let child: ReturnType<typeof spawn> | undefined;
    try {
        child = await spawnCompiledServer (env);
        await destroyAndWaitClosed (child.stderr);
        child.kill ('SIGHUP');
        const { code, signal } = await waitForExit (child);
        assert.equal (code, 0);
        assert.equal (signal, null);
    } finally {
        if (child && child.exitCode === null && child.signalCode === null) {
            child.kill ('SIGKILL');
        }
        fs.rmSync (dir, { 'recursive': true, 'force': true });
    }
});
