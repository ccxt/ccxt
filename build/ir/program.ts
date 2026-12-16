// In-process TypeScript 6 Program loader for the unified CCXT Typed IR pipeline.
// Eliminates the separate ast-transpiler repo boundary and TS7 IPC overhead:
// shares parsed SourceFiles, module resolution, and compatible Programs in-process.

import * as fs from 'node:fs';
import * as path from 'node:path';
import ts from 'typescript6';

export interface IRProgramContext {
    readonly program: ts.Program;
    readonly checker: ts.TypeChecker;
    readonly repoRoot: string;
}

interface CachedSourceFile {
    sf: ts.SourceFile;
    mtimeMs: number;
    size: number;
    immutable: boolean;
}

interface RootProgramState {
    options: ts.CompilerOptions;
    host: ts.CompilerHost;
    sfCache: Map<string, CachedSourceFile>;
    lastCtx?: IRProgramContext;
    lastStamps?: Map<string, string>;
}

const rootStates = new Map<string, RootProgramState>();

function isImmutablePath(resolvedPath: string): boolean {
    return resolvedPath.includes('/node_modules/') || resolvedPath.includes('\\node_modules\\');
}

function statStamp(filePath: string): { mtimeMs: number; size: number; stamp: string } | undefined {
    try {
        const st = fs.statSync(filePath);
        return { mtimeMs: st.mtimeMs, size: st.size, stamp: `${st.mtimeMs}:${st.size}` };
    } catch {
        return undefined;
    }
}

function loadCompilerOptions(resolvedRoot: string): ts.CompilerOptions {
    let compilerOptions: ts.CompilerOptions = {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.Node16,
        moduleResolution: ts.ModuleResolutionKind.Node16,
        allowJs: true,
        esModuleInterop: true,
        strict: false,
        noEmit: true,
        skipLibCheck: true,
    };

    const cfgPath = ts.findConfigFile(resolvedRoot, ts.sys.fileExists, 'tsconfig.json');
    if (cfgPath !== undefined) {
        const cfgFile = ts.readConfigFile(cfgPath, ts.sys.readFile);
        if (!cfgFile.error && cfgFile.config) {
            const parsed = ts.parseJsonConfigFileContent(cfgFile.config, ts.sys, path.dirname(cfgPath));
            compilerOptions = {
                ...parsed.options,
                lib: ['lib.es2022.d.ts'],
                types: [],
                allowJs: false,
                noEmit: true,
                skipLibCheck: true,
                declaration: false,
                sourceMap: false,
            };
        }
    }
    return compilerOptions;
}

function getOrCreateRootState(resolvedRoot: string): RootProgramState {
    const existing = rootStates.get(resolvedRoot);
    if (existing) {
        return existing;
    }
    const options = loadCompilerOptions(resolvedRoot);
    const baseHost = ts.createCompilerHost(options);
    const sfCache = new Map<string, CachedSourceFile>();
    const immutableExists = new Map<string, boolean>();
    const immutableDirExists = new Map<string, boolean>();
    const modResCache = ts.createModuleResolutionCache(
        resolvedRoot,
        (f) => baseHost.getCanonicalFileName(f),
        options,
    );

    const host: ts.CompilerHost = {
        ...baseHost,
        fileExists(fileName: string): boolean {
            if (isImmutablePath(fileName)) {
                const cached = immutableExists.get(fileName);
                if (cached !== undefined) return cached;
                const res = baseHost.fileExists(fileName);
                immutableExists.set(fileName, res);
                return res;
            }
            return baseHost.fileExists(fileName);
        },
        directoryExists: baseHost.directoryExists
            ? (dirName: string): boolean => {
                if (isImmutablePath(dirName)) {
                    const cached = immutableDirExists.get(dirName);
                    if (cached !== undefined) return cached;
                    const res = baseHost.directoryExists!(dirName);
                    immutableDirExists.set(dirName, res);
                    return res;
                }
                return baseHost.directoryExists!(dirName);
            }
            : undefined,
        getSourceFile(fileName, languageVersionOrOptions, onError, shouldCreateNewSourceFile) {
            const key = path.resolve(fileName);
            const immutable = isImmutablePath(key);
            const cached = sfCache.get(key);
            if (cached) {
                if (cached.immutable) {
                    return cached.sf;
                }
                const st = statStamp(key);
                if (st && st.mtimeMs === cached.mtimeMs && st.size === cached.size) {
                    return cached.sf;
                }
            }
            const sf = baseHost.getSourceFile(fileName, languageVersionOrOptions, onError, shouldCreateNewSourceFile);
            if (sf) {
                const st = immutable ? undefined : statStamp(key);
                sfCache.set(key, {
                    sf,
                    mtimeMs: st?.mtimeMs ?? 0,
                    size: st?.size ?? 0,
                    immutable,
                });
            }
            return sf;
        },
        resolveModuleNameLiterals(moduleLiterals, containingFile, redirectedReference, opts, _containingSourceFile, _reusedNames) {
            return moduleLiterals.map((lit) =>
                ts.resolveModuleName(lit.text, containingFile, opts, host, modResCache, redirectedReference),
            );
        },
    };

    const state: RootProgramState = { options, host, sfCache };
    rootStates.set(resolvedRoot, state);
    return state;
}

function canReuseContext(state: RootProgramState, resolvedFiles: readonly string[]): boolean {
    const { lastCtx, lastStamps } = state;
    if (!lastCtx || !lastStamps) return false;
    for (const f of resolvedFiles) {
        if (!lastCtx.program.getSourceFile(f)) return false;
    }
    for (const [filePath, prevStamp] of lastStamps) {
        const st = statStamp(filePath);
        if (!st || st.stamp !== prevStamp) return false;
    }
    return true;
}

/** Load a real TypeScript 6 Program + TypeChecker for one or more CCXT source files. */
export function createIRProgram(filePaths: readonly string[], repoRoot: string = process.cwd()): IRProgramContext {
    const resolvedRoot = path.resolve(repoRoot);
    const resolvedFiles = filePaths.map((f) => path.resolve(resolvedRoot, f));
    const state = getOrCreateRootState(resolvedRoot);

    if (canReuseContext(state, resolvedFiles)) {
        return state.lastCtx!;
    }

    const program = ts.createProgram(resolvedFiles, state.options, state.host, state.lastCtx?.program);
    const checker = program.getTypeChecker();
    const ctx: IRProgramContext = { program, checker, repoRoot: resolvedRoot };

    const stamps = new Map<string, string>();
    for (const sf of program.getSourceFiles()) {
        const key = path.resolve(sf.fileName);
        if (isImmutablePath(key)) continue;
        const cached = state.sfCache.get(key);
        if (cached) {
            stamps.set(key, `${cached.mtimeMs}:${cached.size}`);
        } else {
            const st = statStamp(key);
            if (st) stamps.set(key, st.stamp);
        }
    }
    state.lastCtx = ctx;
    state.lastStamps = stamps;
    return ctx;
}

/** Create an in-memory TypeScript 6 Program + SourceFile for fast unit tests. */
export function createInMemoryIRProgram(
    sourceText: string,
    fileName = 'virtual.ts',
): { program: ts.Program; checker: ts.TypeChecker; sourceFile: ts.SourceFile } {
    const options: ts.CompilerOptions = {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.Node16,
        moduleResolution: ts.ModuleResolutionKind.Node16,
        noEmit: true,
        skipLibCheck: true,
        strict: false,
    };
    const defaultHost = ts.createCompilerHost(options);
    const virtualPath = path.resolve(fileName);
    const sf = ts.createSourceFile(virtualPath, sourceText, ts.ScriptTarget.ES2022, true);
    const host: ts.CompilerHost = {
        ...defaultHost,
        fileExists: (f) => path.resolve(f) === virtualPath || defaultHost.fileExists(f),
        readFile: (f) => (path.resolve(f) === virtualPath ? sourceText : defaultHost.readFile(f)),
        getSourceFile: (f, langVersion, onError, shouldCreate) => {
            if (path.resolve(f) === virtualPath) {
                return sf;
            }
            return defaultHost.getSourceFile(f, langVersion, onError, shouldCreate);
        },
    };
    const program = ts.createProgram([virtualPath], options, host);
    const checker = program.getTypeChecker();
    const resolvedSf = program.getSourceFile(virtualPath) ?? sf;
    return { program, checker, sourceFile: resolvedSf };
}
