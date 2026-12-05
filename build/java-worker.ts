import { Transpiler } from 'ast-transpiler';
import { getProgramBatch } from './worker-program-batch.js';
import { installAllJavaHooks } from './javaTranspiler.js';
import { javaCoreSetHandedSpellings, javaSetBaseMapCallReturnTable, javaSetVenueAsyncReturnSnapshot } from './java-local-types.js';
import log from 'ololog'
import { readFileSync, existsSync } from 'fs';
import { dirname, resolve as resolvePath } from 'path';

// ==== Worker Dependency Resolution ====
// Per-thread warm print cache: files already printed and stage outputs captured early as dependencies.
const threadPrints = new WeakMap<object, { printed: Set<string>, kept: Map<string, any> }> ();
const EXCHANGE_IMPORT = /^import\s+(?:[\w$]+|\{[^}]*\})\s+from\s+'(\.{1,2}\/(?!base\/|abstract\/|test\/|ws\/)[\w-]+)\.js';/gm;
const dependencyCache = new Map<string, string[]> ();
const VENUE_FILE = /(^|[\\/])ts[\\/]src[\\/](?:pro[\\/]|prediction[\\/])?[a-z0-9_]+\.ts$/;

// Transitive venue dependencies imported by `file`, dependencies before dependents.
function javaExchangeDependencies (file: string): string[] {
    const cached = dependencyCache.get (file);
    if (cached !== undefined) return cached;
    const ordered: string[] = [];
    const seen = new Set<string> ([ file ]);
    const visit = (current: string) => {
        let text: string;
        try { text = readFileSync (current, 'utf8'); } catch (e) { return; }
        for (const match of text.matchAll (EXCHANGE_IMPORT)) {
            const dependency = resolvePath (dirname (current), match[1] + '.ts');
            if (seen.has (dependency) || !VENUE_FILE.test (dependency) || !existsSync (dependency)) continue;
            seen.add (dependency);
            visit (dependency);
            ordered.push (dependency);
        }
    };
    visit (file);
    dependencyCache.set (file, ordered);
    return ordered;
}

// task payload posted by javaTranspiler.ts#webworkerTranspile (structured clone)
interface JavaWorkerTask {
    transpilerConfig: any;
    configKey?: string;
    file?: string;
    files?: string[];
    roots?: string[];
    handed?: Record<string, Record<string, string[]>>;
    handedKey?: string;
    baseMapReturns?: Record<string, string[]>;
    venueAsyncReturns?: { entries: [string, string][], tuples: string[] };
}

// ==== Worker Entry & Batch Transpilation ====
// Cached per worker thread; rebuilt only on configKey change (programCache survives across rebuilds).
let cachedTranspiler: Transpiler | null = null;
let cachedConfigKey: string | null = null;
let programCache: ReturnType<typeof Transpiler.createProgramCache> | null = null;

const verbose = !!process.env['CCXT_TRANSPILE_VERBOSE'];

export default async ({ transpilerConfig, configKey, file, files, roots, handed, handedKey, baseMapReturns, venueAsyncReturns }: JavaWorkerTask) => {
    javaCoreSetHandedSpellings (handedKey ?? '', handed);
    javaSetBaseMapCallReturnTable (baseMapReturns);
    javaSetVenueAsyncReturnSnapshot (venueAsyncReturns);
    const key = configKey || JSON.stringify (transpilerConfig);
    if (!cachedTranspiler || cachedConfigKey !== key) {
        if (!programCache) programCache = Transpiler.createProgramCache ();
        cachedTranspiler = new Transpiler (transpilerConfig, programCache);
        cachedTranspiler.setVerboseMode (false);
        installAllJavaHooks (cachedTranspiler);
        cachedConfigKey = key;
    }
    const transpiler = cachedTranspiler;
    const filePaths: string[] = files ?? [ file as string ];
    // Full stage root list lets each worker build one shared ts.Program across tasks.
    const programRoots = (roots && roots.length) ? roots : filePaths;
    const batch = getProgramBatch (transpiler, programRoots, key);
    const print = (f: string) => (batch ? batch.transpileJavaByPath (f) : transpiler.transpileJavaByPath (f));
    let stageFiles: Set<string> | undefined;
    const result: any[] = [];
    for (const filePath of filePaths) {
        if (verbose) log.blue ('[worker][java] Transpiling', filePath);
        if (!VENUE_FILE.test (filePath)) { result.push (print (filePath)); continue; }
        // Warm imported venue ancestors first per program batch so declaration records are schedule-independent.
        const owner: object = (batch as any) ?? transpiler;
        let state = threadPrints.get (owner);
        if (state === undefined) {
            state = { printed: new Set<string> (), kept: new Map<string, any> () };
            threadPrints.set (owner, state);
        }
        if (stageFiles === undefined) stageFiles = new Set<string> (programRoots.map ((f: string) => resolvePath (f)));
        for (const dependency of javaExchangeDependencies (filePath)) {
            if (state.printed.has (dependency)) continue;
            const output = print (dependency);
            state.printed.add (dependency);
            if (stageFiles.has (dependency)) state.kept.set (dependency, output);
        }
        const absolute = resolvePath (filePath);
        const early = state.kept.get (absolute);
        if (early !== undefined) {
            state.kept.delete (absolute);
            result.push (early);
        } else {
            result.push (print (filePath));
            state.printed.add (absolute);
        }
    }
    return result;
}
