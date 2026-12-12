import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import Transpiler, {
    FORBIDDEN_HELPERS_BY_LANG,
    assertNoForbiddenHelpers,
    findForbiddenHelperCalls,
} from 'ast-transpiler';

const REPO_ROOT = process.cwd();

function walk(dir, ext) {
    const out = [];
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            out.push(...walk(full, ext));
        } else if (entry.name.endsWith(ext)) {
            out.push(full);
        }
    }
    return out;
}

const RUNTIME_SKIP = {
    go: (rel) =>
        rel.endsWith('_test.go') ||
        /^go\/v4\/(?:exchange|exchange_(?!generated\.go|errors\.go|wrappers\.go|wrapper_structs\.go|typed_interface\.go|types\.go|dynamic\.go|prediction\.go)|ws_|base_)/.test(rel),
    java: (rel) =>
        /\/(?:Client|Throttler|Precise|JsonHelper|TypeHelper|OrderBook.*|ArrayCache.*)\.java$/.test(rel),
    csharp: (rel) =>
        /^cs\/ccxt\/static\//.test(rel) ||
        (/^cs\/ccxt\/base\//.test(rel) && !/^cs\/ccxt\/base\/(?:Exchange\.(?:BaseMethods|TradingMethods|Errors|Types|Wrappers|PredictionAliases)|PredictionExchange|PredictionTypes)\.cs$/.test(rel)),
    rust: (rel) =>
        (/^rust\/ccxt-common\/src\//.test(rel) && !/^rust\/ccxt-common\/src\/(?:exchange_generated|prediction_exchange_generated|errors)\.rs$/.test(rel)) ||
        /^rust\/ccxt-pro\/src\/pro\/(?:cache|order_book|client|future)\.rs$/.test(rel),
};

const SCAN_TARGETS = [
    { lang: 'go', dirs: ['go/v4'], ext: '.go' },
    { lang: 'java', dirs: ['java/lib/src/main/java/io/github/ccxt'], ext: '.java' },
    { lang: 'csharp', dirs: ['cs/ccxt'], ext: '.cs' },
    {
        lang: 'rust',
        dirs: [
            'rust/ccxt-common/src',
            'rust/ccxt-base/src',
            'rust/ccxt-pro/src',
            'rust/ccxt-prediction/src',
            'rust/ccxt/src',
        ],
        ext: '.rs',
    },
];

for (const target of SCAN_TARGETS) {
    test(`committed generated ${target.lang} library files have 0 forbidden deleted-helper calls`, () => {
        const forbidden = new Set(FORBIDDEN_HELPERS_BY_LANG[target.lang]);
        assert.ok(forbidden.size > 0, `expected non-empty forbidden set for ${target.lang}`);
        const skip = RUNTIME_SKIP[target.lang];
        const files = target.dirs
            .flatMap((d) => walk(path.join(REPO_ROOT, d), target.ext))
            .map((full) => ({ full, rel: path.relative(REPO_ROOT, full).replace(/\\/g, '/') }))
            .filter(({ rel }) => !skip(rel));
        assert.ok(files.length > 0, `expected generated files for ${target.lang}`);

        const violations = [];
        for (const { full, rel } of files) {
            const code = fs.readFileSync(full, 'utf8');
            const hits = findForbiddenHelperCalls(code, target.lang, forbidden);
            for (const h of hits) {
                violations.push(`${rel}:${h.line} [${h.helper}] ${h.lineText}`);
            }
        }
        assert.equal(
            violations.length,
            0,
            `Found ${violations.length} forbidden deleted-helper call(s) in ${target.lang}:\n` + violations.slice(0, 20).join('\n'),
        );
    });
}

test('untyped fallback triggers explicit fail-loud transpile-time error across Go, Java, C#, and Rust', () => {
    const strict = new Transpiler({ verbose: false, failOnForbiddenHelpers: true });

    assert.throws(
        () => strict.transpileGo('class T { f(a: any, b: any) { return a + b; } }'),
        /Refusing to emit deleted runtime helper.*Add/s,
    );
    assert.throws(
        () => strict.transpileJava('class T { f(d: any) { return Object.values(d); } }'),
        /Refusing to emit deleted runtime helper.*Helpers\.objectValues/s,
    );
    assert.throws(
        () => strict.transpileCSharp('class T { f(n: any) { return n.toFixed(2); } }'),
        /Refusing to emit deleted runtime helper.*toFixed/s,
    );
    assert.throws(
        () => strict.transpileRust('class T { f(x: any) { return x.toFixed(2); } }'),
        /Refusing to emit deleted runtime helper.*to_fixed/s,
    );

    assert.throws(
        () => assertNoForbiddenHelpers('fn f(x: Value) -> Value { object_keys(&x) }', 'rust', new Set(FORBIDDEN_HELPERS_BY_LANG.rust), 'rust/ccxt-pro/src/pro/demo.rs'),
        /demo\.rs:1.*object_keys/s,
    );
});
