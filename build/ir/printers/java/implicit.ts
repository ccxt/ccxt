import { readFileSync, statSync } from 'node:fs';
import type { JavaPrintContext } from './context.js';
import { capitalizeJava } from './types.js';

const apiRoot = new URL('../../../../java/lib/src/main/java/io/github/ccxt/api/', import.meta.url);
const fallback = 'CompletableFuture<?>';

interface ApiDeclarations {
    version: string;
    parent?: string;
    returns: Map<string, string>;
}

const cache = new Map<string, ApiDeclarations>();

function fileVersion(file: URL): string | undefined {
    const stat = statSync(file, { bigint: true, throwIfNoEntry: false });
    return stat && `${stat.ino}:${stat.mtimeNs}:${stat.size}`;
}

function loadApi(name: string): ApiDeclarations | undefined {
    const file = new URL(`${name}Api.java`, apiRoot);
    const version = fileVersion(file);
    if (!version) return undefined;
    const cached = cache.get(name);
    if (cached?.version === version) return cached;

    let source: string;
    try {
        source = readFileSync(file, 'utf8');
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
        throw error;
    }
    // generateImplicitAPI writes files in place. Never cache a partial or changing file.
    if (!/\n}\s*$/.test(source) || fileVersion(file) !== version) return undefined;

    // Derived APIs extend the imported REST exchange, which extends its own API.
    const parent = /^import io\.github\.ccxt\.exchanges\.(\w+);/m.exec(source)?.[1];
    const returns = new Map<string, string>();
    const signature = /^\s*public\s+(?:java\.util\.concurrent\.)?(CompletableFuture<[^\r\n]+?>)\s+(\w+)\s*\(Object\.\.\. optionalArgs\)/gm;
    for (const [, type, method] of source.matchAll(signature)) {
        returns.set(method, type.replace(/\bjava\.util\./g, ''));
    }
    const api = { version, parent, returns };
    cache.set(name, api);
    return api;
}

export function implicitApiReturnType(ctx: JavaPrintContext, method: string): string {
    // Mirror resolveSuperClass: pro uses the REST class, not a separate pro API.
    const base = ctx.isWs ? ctx.mod.classes[0]?.superClass : undefined;
    const name = base?.endsWith('Rest') ? capitalizeJava(base.slice(0, -4)) : ctx.className;
    let apiName: string | undefined = (ctx.isPrediction ? 'prediction/' : '') + name;
    const seen = new Set<string>();
    while (apiName && !seen.has(apiName)) {
        seen.add(apiName);
        const api = loadApi(apiName);
        const type = api?.returns.get(method);
        if (type) return type;
        apiName = api?.parent;
    }
    return fallback;
}
