// Turns a code run into the few product facts the playground reports to PostHog: which
// exchange(s) and which unified method(s) the snippet uses, and how the run ended. Only
// names that exist in ccxt (exchange ids, Exchange methods, error classes) or a compiler's
// error code ever leave this module: never the code, its strings, or its output.
import type { RunResult } from "./runners";

type CcxtFacts = {
  exchangeIds: Set<string>;
  // method name with case and underscores removed -> canonical camelCase name
  methods: Map<string, string>;
  errorNames: Set<string>;
};

let facts: Promise<CcxtFacts> | undefined;

// Loaded once, and only when analytics is on (the run route calls this after the run).
function ccxtFacts(): Promise<CcxtFacts> {
  facts ??= import("ccxt").then(({ default: ccxt }) => {
    const exchangeIds = new Set<string>([...ccxt.exchanges, ...((ccxt as { prediction?: { exchanges?: string[] } }).prediction?.exchanges ?? [])]);
    const methods = new Map<string, string>();
    for (const name of Object.getOwnPropertyNames(ccxt.Exchange.prototype)) {
      if (/^(fetch|watch|unWatch|create|cancel|edit|load|set|transfer|withdraw|close|reduce|add|borrow|repay)[A-Z]/.test(name)) {
        methods.set(name.toLowerCase(), name);
      }
    }
    const errorNames = new Set<string>();
    for (const [name, value] of Object.entries(ccxt)) {
      if (typeof value === "function" && (value === ccxt.BaseError || value.prototype instanceof ccxt.BaseError)) errorNames.add(name);
    }
    return { exchangeIds, methods, errorNames };
  });
  return facts;
}

const EXCHANGE_PATTERNS = [
  /\bccxt(?:\.pro|\.prediction)?\.([A-Za-z][A-Za-z0-9_]*)/g, // ts, python, go (ccxt.NewBinance), c# (ccxt.Binance)
  /\bccxt(?:\\+pro)?\\+([A-Za-z][A-Za-z0-9_]*)/g, // php \ccxt\binance
  /\bnew\s+([A-Z][A-Za-z0-9_]*)\s*\(/g, // java, c# (new Binance())
  /\b([A-Z][A-Za-z0-9_]*)::new\b/g, // rust (Binance::new)
  /\bexchanges\.([A-Z][A-Za-z0-9_]*)\b/g, // java import io.github.ccxt.exchanges.Binance
  /\bccxt\s*\[\s*['"]([a-z0-9]+)['"]\s*\]/g, // ts ccxt['binance']
  /\bgetattr\s*\(\s*ccxt[\w.]*\s*,\s*['"]([a-z0-9]+)['"]/g, // python getattr(ccxt, 'binance')
];

function exchangeId(candidate: string, ids: Set<string>): string | undefined {
  const lower = candidate.toLowerCase();
  if (ids.has(lower)) return lower;
  if (lower.startsWith("new") && ids.has(lower.slice(3))) return lower.slice(3); // go NewBinance
  return undefined;
}

export type RunDescription = {
  exchange: string | null;
  exchanges: string[];
  method: string | null;
  methods: string[];
};

export async function describeRun(code: string): Promise<RunDescription> {
  const { exchangeIds, methods } = await ccxtFacts();
  const exchanges: string[] = [];
  for (const pattern of EXCHANGE_PATTERNS) {
    for (const match of code.matchAll(pattern)) {
      const id = exchangeId(match[1], exchangeIds);
      if (id && !exchanges.includes(id)) exchanges.push(id);
    }
  }
  const found: string[] = [];
  // fetchTicker, fetch_ticker, FetchTicker (go/c#) all normalise to "fetchticker"
  for (const match of code.matchAll(/\b[A-Za-z][A-Za-z0-9_]*\b/g)) {
    const name = methods.get(match[0].replace(/_/g, "").toLowerCase());
    if (name && !found.includes(name)) found.push(name);
  }
  // loadMarkets is plumbing: report it as the method only when nothing else is called
  const primary = found.find((m) => m !== "loadMarkets") ?? found[0] ?? null;
  return {
    exchange: exchanges[0] ?? null,
    exchanges: exchanges.slice(0, 5),
    method: primary,
    methods: found.slice(0, 10),
  };
}

export type RunOutcome = "success" | "timeout" | "error";

const BUILTIN_ERRORS = new Set([
  // JavaScript / TypeScript
  "TypeError", "ReferenceError", "SyntaxError", "RangeError", "AggregateError",
  // Python
  "NameError", "AttributeError", "KeyError", "IndexError", "ValueError", "ImportError",
  "ModuleNotFoundError", "ZeroDivisionError", "RuntimeError", "IndentationError", "JSONDecodeError",
  // PHP
  "ParseError", "ArgumentCountError", "DivisionByZeroError",
  // Java
  "NullPointerException", "IllegalArgumentException", "IllegalStateException", "ClassCastException",
  "ArithmeticException", "ArrayIndexOutOfBoundsException", "NoSuchMethodError", "ClassNotFoundException",
  "CompletionException", "ExecutionException",
  // C#
  "NullReferenceException", "ArgumentException", "ArgumentNullException", "InvalidOperationException",
  "KeyNotFoundException", "FormatException", "IndexOutOfRangeException", "NotImplementedException",
  "TaskCanceledException", "HttpRequestException", "InvalidCastException",
]);

// How the run ended, as a class name and never a message: the first ccxt error class in the
// output (BadSymbol, RequestTimeout, ...), else the language's own error class (TypeError,
// NameError, NullPointerException), a compiler error code, or "nonzero_exit".
export async function classifyRun(result: RunResult): Promise<{ outcome: RunOutcome; errorClass: string | null }> {
  if (result.timedOut) return { outcome: "timeout", errorClass: "timeout" };
  if (result.exitCode === 0) return { outcome: "success", errorClass: null };
  const { errorNames } = await ccxtFacts();
  const output = result.stderr + "\n" + result.stdout;
  for (const match of output.matchAll(/\b([A-Z][A-Za-z]+)\b/g)) {
    if (errorNames.has(match[1])) return { outcome: "error", errorClass: match[1] };
  }
  const rustc = output.match(/\berror\[(E\d{4})\]/);
  if (rustc) return { outcome: "error", errorClass: `rustc:${rustc[1]}` };
  const csc = output.match(/\berror (CS\d{4})\b/);
  if (csc) return { outcome: "error", errorClass: `csc:${csc[1]}` };
  // built-in error classes only: a class the snippet defines itself is part of its code
  for (const match of output.matchAll(/\b([A-Z][A-Za-z]+(?:Error|Exception))\b/g)) {
    if (BUILTIN_ERRORS.has(match[1])) return { outcome: "error", errorClass: match[1] };
  }
  if (/\.go:\d+:\d+: /.test(output)) return { outcome: "error", errorClass: "go:compile" };
  if (/\.java:\d+: error:/.test(output)) return { outcome: "error", errorClass: "javac:compile" };
  if (/\bPHP (Parse|Fatal) error\b/.test(output)) return { outcome: "error", errorClass: "php:fatal" };
  if (/\bpanicked at\b|^panic: /m.test(output)) return { outcome: "error", errorClass: "panic" };
  if (result.exitCode === null) return { outcome: "error", errorClass: "not_started" };
  return { outcome: "error", errorClass: "nonzero_exit" };
}
