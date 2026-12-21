// Run: npx tsx --test build/tests/test.php-shape-native.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { createInMemoryIRProgram, lowerSourceFile, PhpPrinter } from '../ir/index.js';

const phpPrinter = new PhpPrinter ();

interface RenderOpts {
    async?: boolean;
    isWs?: boolean;
    phpAsyncClosure?: boolean;
    scriptMode?: boolean;
    extraClassBody?: string;
    methodSig?: string;
    isAsyncMethod?: boolean;
}

function buildModule (body: string, paramsSig = 'd: Dict, k: string, nk: Str, ni: Int, flag: Bool, x: any, rows: any[], exchange: any', opts: RenderOpts = {}) {
    const asyncKw = opts.isAsyncMethod ? 'async ' : '';
    const retSig = opts.methodSig ?? (opts.isAsyncMethod ? 'Promise<any>' : 'any');
    const src = `
        type Str = string | undefined;
        type Int = number | undefined;
        type Num = number | undefined;
        type Bool = boolean | undefined;
        type Dict = Record<string, any>;
        type NullableDict = Dict | undefined;
        type List = any[];
        type NullableList = List | undefined;
        class ArrayCache {}
        class OrderBookSide {}
        class Base {
            options: Dict = {};
            fees: Dict = {};
            safeBool (d: any, k: any, def?: Bool): Bool { return def; }
            safeDict (d: any, k: any, def?: NullableDict): NullableDict { return def; }
            safeList (d: any, k: any, def?: NullableList): NullableList { return def; }
            account (): Dict { return {}; }
            getDict (): Dict { return {}; }
            getList (): List { return []; }
            getFlag (): Bool { return undefined; }
            getKey (): Str { return undefined; }
            mutate (d: Dict): Dict { return d; }
            consume (a: any, b?: any): void {}
            async fetchOne (): Promise<Dict> { return {}; }
        }
        export default class X extends Base {
            ${opts.extraClassBody ?? ''}
            ${asyncKw}demo (${paramsSig}): ${retSig} {
                ${body}
            }
        }`;
    const { checker, sourceFile } = createInMemoryIRProgram (src, 'shape.ts');
    return lowerSourceFile (sourceFile, checker, { strict: true, isWs: opts.isWs ?? false });
}

function phpOf (body: string, paramsSig?: string, opts: RenderOpts = {}): string {
    const mod = buildModule (body, paramsSig, opts);
    return phpPrinter.printModule (mod, {
        async: opts.async ?? false,
        includeHeader: false,
        includeImports: false,
        phpAsyncClosure: opts.phpAsyncClosure ?? false,
        scriptMode: opts.scriptMode ?? false,
        uncamelcaseIdentifiers: opts.scriptMode ?? false,
    });
}

function assertHas (php: string, expected: string) {
    assert.ok (php.includes (expected), `expected:\n${expected}\n--- got ---\n${php}`);
}

function assertNotHas (php: string, forbidden: string) {
    assert.ok (!php.includes (forbidden), `did not expect:\n${forbidden}\n--- got ---\n${php}`);
}

function countOccurrences (haystack: string, needle: string): number {
    return haystack.split (needle).length - 1;
}

test ('safeBool with literal false/true defaults emits single-lookup native boolean expressions', () => {
    const php = phpOf (`
        const a = this.safeBool (d, 'active', false);
        const b = this.safeBool (d, 'active', true);
        if (this.safeBool (d, 'spot', false)) {
            this.consume (a);
        }
        if (!this.safeBool (d, 'margin', false)) {
            this.consume (b);
        }
        const both = a && this.safeBool (d, 'swap', true);
        return this.safeBool (d, 'future', false);
    `);
    assertHas (php, "$a = is_array($d) && ($d['active'] ?? null) === true;");
    assertHas (php, "$b = !is_array($d) || ($d['active'] ?? null) !== false;");
    assertHas (php, "if (is_array($d) && ($d['spot'] ?? null) === true) {");
    assertHas (php, "if (!(is_array($d) && ($d['margin'] ?? null) === true)) {");
    assertHas (php, "$both = $a && (!is_array($d) || ($d['swap'] ?? null) !== false);");
    assertHas (php, "return is_array($d) && ($d['future'] ?? null) === true;");
    assertNotHas (php, '$this->safe_bool');
});

test ('safeBool with omitted/null/variable default uses statement hoist or inline dictLit', () => {
    const php = phpOf (`
        const a = this.safeBool (d, 'active');
        const b = this.safeBool (d, 'active', undefined);
        const c = this.safeBool (d, 'active', flag);
        const obj = {
            'active': this.safeBool (d, 'active'),
            'spot': this.safeBool (d, 'spot', false),
        };
        return obj;
    `);
    assertHas (php, "$_v = is_array($d) ? ($d['active'] ?? null) : null;\n        $a = is_bool($_v) ? $_v : null;");
    assertHas (php, "$_v = is_array($d) ? ($d['active'] ?? null) : null;\n        $b = is_bool($_v) ? $_v : null;");
    assertHas (php, "$_v = is_array($d) ? ($d['active'] ?? null) : null;\n        $c = is_bool($_v) ? $_v : $flag;");
    assertHas (php, "'active' => ((is_array($d) && is_bool($d['active'] ?? null)) ? $d['active'] : null),");
    assertHas (php, "'spot' => (is_array($d) && ($d['spot'] ?? null) === true),");
    assertNotHas (php, '$this->safe_bool');
});

test ('safeDict lowers with exact PHP 8.1 empty-array-is-dict semantics', () => {
    const php = phpOf (`
        const a = this.safeDict (d, 'info');
        const b = this.safeDict (d, 'info', {});
        let c: NullableDict = undefined;
        c = this.safeDict (d, 'limits', a);
        const nested = this.safeDict (this.safeDict (d, 'a'), 'b', {});
        const obj = {
            'fee': this.safeDict (d, 'fee', {}),
        };
        return obj;
    `);
    assertHas (php, "$_v = is_array($d) ? ($d['info'] ?? null) : null;\n        $a = (is_array($_v) && ($_v === array() || !array_is_list($_v))) ? $_v : null;");
    assertHas (php, "$_v = is_array($d) ? ($d['info'] ?? null) : null;\n        $b = (is_array($_v) && ($_v === array() || !array_is_list($_v))) ? $_v : array();");
    assertHas (php, "$_v = is_array($d) ? ($d['limits'] ?? null) : null;\n        $c = (is_array($_v) && ($_v === array() || !array_is_list($_v))) ? $_v : $a;");
    assertHas (
        php,
        "$_v = is_array($d) ? ($d['a'] ?? null) : null;\n"
        + "        $_r = (is_array($_v) && ($_v === array() || !array_is_list($_v))) ? $_v : null;\n"
        + "        $_v2 = is_array($_r) ? ($_r['b'] ?? null) : null;\n"
        + "        $nested = (is_array($_v2) && ($_v2 === array() || !array_is_list($_v2))) ? $_v2 : array();",
    );
    assertHas (php, "'fee' => ((is_array($d) && is_array($d['fee'] ?? null) && ($d['fee'] === array() || !array_is_list($d['fee']))) ? $d['fee'] : array()),");
    assertNotHas (php, '$this->safe_dict');
});

test ('safeList lowers with exact PHP 8.1 array_is_list semantics including foreach and dictLit', () => {
    const php = phpOf (`
        const a = this.safeList (d, 'items');
        const b = this.safeList (d, 'items', []);
        const c = this.safeList (d, 'items', rows);
        for (const row of this.safeList (d, 'rows', [])) {
            this.consume (row);
        }
        const obj = {
            'fees': this.safeList (d, 'fees', []),
        };
        return obj;
    `);
    assertHas (php, "$_v = is_array($d) ? ($d['items'] ?? null) : null;\n        $a = (is_array($_v) && array_is_list($_v)) ? $_v : null;");
    assertHas (php, "$_v = is_array($d) ? ($d['items'] ?? null) : null;\n        $b = (is_array($_v) && array_is_list($_v)) ? $_v : array();");
    assertHas (php, "$_v = is_array($d) ? ($d['items'] ?? null) : null;\n        $c = (is_array($_v) && array_is_list($_v)) ? $_v : $rows;");
    assertHas (
        php,
        "$_v = is_array($d) ? ($d['rows'] ?? null) : null;\n"
        + "        foreach (((is_array($_v) && array_is_list($_v)) ? $_v : array()) as $row) {",
    );
    assertHas (php, "'fees' => ((is_array($d) && is_array($d['fees'] ?? null) && array_is_list($d['fees'])) ? $d['fees'] : array()),");
    assertNotHas (php, '$this->safe_list');
});

test ('shape comparisons against true/false/null fold cleanly without hoisting across elseif', () => {
    const php = phpOf (`
        if (this.safeBool (d, 'isMaker') === true) {
            this.consume (1);
        } else if (this.safeBool (d, 'isMaker') === false) {
            this.consume (2);
        }
        if (this.safeDict (d, 'meta') !== undefined) {
            this.consume (3);
        } else if (this.safeList (d, 'items') === undefined) {
            this.consume (4);
        }
        const flipped = true === this.safeBool (d, 'ok');
        const notTrue = this.safeBool (d, 'k') !== true;
        const notNull = this.safeBool (d, 'k') !== undefined;
        const isNull = this.safeBool (d, 'k') === undefined;
    `);
    assertHas (php, "if (is_array($d) && ($d['isMaker'] ?? null) === true) {");
    assertHas (php, "} elseif (is_array($d) && ($d['isMaker'] ?? null) === false) {");
    assertHas (
        php,
        "$_v = is_array($d) ? ($d['meta'] ?? null) : null;\n"
        + "        if (is_array($_v) && ($_v === array() || !array_is_list($_v))) {",
    );
    assertHas (php, "} elseif (!(is_array($d) && is_array($d['items'] ?? null) && array_is_list($d['items']))) {");
    assertHas (php, "$flipped = is_array($d) && ($d['ok'] ?? null) === true;");
    assertHas (php, "$notTrue = !is_array($d) || ($d['k'] ?? null) !== true;");
    assertHas (php, "$notNull = is_array($d) && is_bool($d['k'] ?? null);");
    assertHas (php, "$isNull = !is_array($d) || !is_bool($d['k'] ?? null);");
    assertNotHas (php, '$this->safe_bool');
    assertNotHas (php, '$this->safe_dict');
    assertNotHas (php, '$this->safe_list');
});

test ('guards nullable/dynamic keys against PHP null->empty-string coercion and handles loop counters safely', () => {
    const php = phpOf (`
        const a = this.safeBool (d, k, false);
        const b = this.safeBool (d, nk, true);
        const c = this.safeDict (d, ni, {});
        const badAny = this.safeBool (d, x, false);
        for (let i = 0; i < rows.length; i++) {
            const row = this.safeDict (rows, i, {});
            this.consume (row);
        }
        for (let j = 0; j < rows.length; j++) {
            j = j + 1;
            const row2 = this.safeDict (rows, j, {});
            this.consume (row2);
        }
        for (let m = 0; m < rows.length; m++) {
            for (const m of rows) {
                this.consume (m);
            }
            const row3 = this.safeDict (rows, m, {});
            this.consume (row3);
        }
    `, 'd: Dict, k: string, nk: Str, ni: Int, flag: Bool, x: any, rows: any[], exchange: any, flt: Num, unionKey: string | number');
    assertHas (php, '$a = is_array($d) && $k !== null && ($d[$k] ?? null) === true;');
    assertHas (php, '$b = !is_array($d) || $nk === null || ($d[$nk] ?? null) !== false;');
    assertHas (php, '$_v = (is_array($d) && $ni !== null) ? ($d[$ni] ?? null) : null;');
    assertHas (php, '$badAny = $this->safe_bool($d, $x, false);');
    // Guaranteed int forRange counter i needs no !== null check
    assertHas (php, '$_v = is_array($rows) ? ($rows[$i] ?? null) : null;');
    // Reassigned counter j or shadowed counter m keeps !== null guard
    assertHas (php, '$_v = (is_array($rows) && $j !== null) ? ($rows[$j] ?? null) : null;');
    assertHas (php, '$_v = (is_array($rows) && $m !== null) ? ($rows[$m] ?? null) : null;');

    const oddKeys = phpOf (`
        const f = this.safeDict (d, flt, {});
        const u = this.safeList (d, unionKey, []);
    `, 'd: Dict, flt: Num, unionKey: string | number');
    assertHas (oddKeys, '$f = $this->safe_dict($d, $flt, array());');
    assertHas (oddKeys, '$u = $this->safe_list($d, $unionKey, array());');
});

test ('ArrayAccess guard applies to any/class/union receivers, WS modules, and base class methods', () => {
    const restPhp = phpOf (`
        const a = this.safeDict (x, 'k', {});
        const b = this.safeDict (cache, 0, {});
        const c = this.safeList (mixedBook, 'bids', []);
        const plain = this.safeDict (nd, 'k', {});
    `, 'x: any, cache: ArrayCache, mixedBook: Dict | OrderBookSide, nd: NullableDict');
    assertHas (restPhp, "$_v = (is_array($x) || $x instanceof \\ArrayAccess) ? ($x['k'] ?? null) : null;");
    assertHas (restPhp, '$_v = (is_array($cache) || $cache instanceof \\ArrayAccess) ? ($cache[0] ?? null) : null;');
    assertHas (restPhp, "$_v = (is_array($mixedBook) || $mixedBook instanceof \\ArrayAccess) ? ($mixedBook['bids'] ?? null) : null;");
    assertHas (restPhp, "$_v = is_array($nd) ? ($nd['k'] ?? null) : null;");

    const wsPhp = phpOf (`
        const a = this.safeDict (d, 'k', {});
        const obj = {
            'nested': this.safeDict (d, 'k', {}),
            'flag': this.safeBool (d, 'ok', false),
        };
        return obj;
    `, 'd: Dict', { isWs: true, async: true });
    assertHas (wsPhp, "$_v = (is_array($d) || $d instanceof \\ArrayAccess) ? ($d['k'] ?? null) : null;");
    // Non-hoistable dictLit in WS does not duplicate ArrayAccess offsetGet for safeDict
    assertHas (wsPhp, "'nested' => $this->safe_dict($d, 'k', array()),");
    assertHas (wsPhp, "'flag' => ((is_array($d) || $d instanceof \\ArrayAccess) && ($d['ok'] ?? null) === true),");
});

test ('effectful receiver/key are evaluated once in order, short-circuiting and ordering are preserved, and temp names avoid collisions', () => {
    const php = phpOf (`
        const _v = 1;
        const _r = 2;
        const _k = 3;
        const a = this.safeDict (this.getDict (), this.getKey (), {});
        const b = flag ? this.safeDict (this.getDict (), 'k', {}) : {};
        const c = flag && this.safeBool (this.getDict (), 'ok', false);
        this.consume (this.options, this.safeDict (this.mutate (d), 'k', {}));
        this.consume (this.mutate (d), this.safeDict (d, 'k', {}));
        return [ _v, _r, _k, a, b, c ];
    `);
    // Existing _v/_r/_k locals force _v2/_r2/_k2 temps
    assertHas (
        php,
        '$_r2 = $this->get_dict();\n'
        + '        $_k2 = $this->get_key();\n'
        + '        $_v2 = (is_array($_r2) && $_k2 !== null) ? ($_r2[$_k2] ?? null) : null;\n'
        + '        $a = (is_array($_v2) && ($_v2 === array() || !array_is_list($_v2))) ? $_v2 : array();',
    );
    // Short-circuited ternary/logical RHS with effectful receiver stays as $this->safe_* (not hoisted!)
    assertHas (php, "$b = $flag ? $this->safe_dict($this->get_dict(), 'k', array()) : array();");
    assertHas (php, "$c = $flag && $this->safe_bool($this->get_dict(), 'ok', false);");
    // Impure arg2 is NOT hoisted ahead of reading $this->options in arg1
    assertHas (php, "$this->consume($this->options, $this->safe_dict($this->mutate($d), 'k', array()));");
    // Pure arg2 after impure arg1 is NOT hoisted ahead of $this->mutate($d); lowered inline after it
    assertHas (php, "$this->consume($this->mutate($d), ((is_array($d) && is_array($d['k'] ?? null) && ($d['k'] === array() || !array_is_list($d['k']))) ? $d['k'] : array()));");
    assert.equal (countOccurrences (php, '$this->get_dict()'), 3);
    assert.equal (countOccurrences (php, '$this->get_key()'), 1);
});

test ('async methods (flat do_* and phpAsyncClosure) hoist safely inside async body and keep strict return types', () => {
    const flatAsync = phpOf (`
        const data = this.safeDict (await this.fetchOne (), 'data');
        return data;
    `, 'd: Dict', { async: true, isAsyncMethod: true, methodSig: 'Promise<NullableDict>' });
    assertHas (flatAsync, 'public function demo(array $d): PromiseInterface {');
    assertHas (flatAsync, 'return Async\\async(self::do_demo(...))($d);');
    assertHas (
        flatAsync,
        'private function do_demo(array $d) {\n'
        + '        $_r = Async\\await($this->fetch_one());\n'
        + "        $_v = is_array($_r) ? ($_r['data'] ?? null) : null;\n"
        + '        $data = (is_array($_v) && ($_v === array() || !array_is_list($_v))) ? $_v : null;\n'
        + '        return $data;\n'
        + '    }',
    );

    const closureAsync = phpOf (`
        const data = this.safeList (await this.fetchOne (), 'rows', []);
        return data;
    `, 'd: Dict', { async: true, phpAsyncClosure: true, isAsyncMethod: true, methodSig: 'Promise<List>' });
    assertHas (
        closureAsync,
        'return Async\\async(function () use ($d) {\n'
        + '            $_r = Async\\await($this->fetch_one());\n'
        + "            $_v = is_array($_r) ? ($_r['rows'] ?? null) : null;\n"
        + '            $data = (is_array($_v) && array_is_list($_v)) ? $_v : array();\n'
        + '            return $data;\n'
        + '        }) ();',
    );

    const nullableRet = phpOf (`
        if (flag) {
            return undefined;
        }
        return this.safeDict (d, 'data', {});
    `, 'd: Dict, flag: boolean', { methodSig: 'Dict' });
    assertHas (nullableRet, 'public function demo(array $d, bool $flag): ?array {');
});

test ('preserves non-this calls, effectful defaults, subclass overrides, and public helper definitions', () => {
    const nonThis = phpOf (`
        const a = exchange.safeBool (d, 'k', false);
        const b = exchange.safeDict (d, 'k', {});
        const c = exchange.safeList (d, 'k', []);
        return [ a, b, c ];
    `, undefined, { scriptMode: true });
    assertHas (nonThis, "$a = $exchange->safe_bool($d, 'k', false);");
    assertHas (nonThis, "$b = $exchange->safe_dict($d, 'k', array());");
    assertHas (nonThis, "$c = $exchange->safe_list($d, 'k', array());");

    const effectfulDef = phpOf (`
        const a = this.safeBool (d, 'k', this.getFlag ());
        const b = this.safeDict (d, 'k', this.account ());
        const c = this.safeList (d, 'k', this.getList ());
        return [ a, b, c ];
    `);
    assertHas (effectfulDef, "$a = $this->safe_bool($d, 'k', $this->get_flag());");
    assertHas (effectfulDef, "$b = $this->safe_dict($d, 'k', $this->account());");
    assertHas (effectfulDef, "$c = $this->safe_list($d, 'k', $this->get_list());");

    const overridden = phpOf (`
        const a = this.safeBool (d, 'k', false);
        const b = this.safeDict (d, 'k', {});
        const c = this.safeList (d, 'k', []);
        return [ a, b, c ];
    `, undefined, {
        extraClassBody: 'override safeDict (d: any, k: any, def?: NullableDict): NullableDict { return def; }',
    });
    assertHas (overridden, "$a = is_array($d) && ($d['k'] ?? null) === true;");
    assertHas (overridden, "$b = $this->safe_dict($d, 'k', array());");
    assertHas (overridden, "$_v = is_array($d) ? ($d['k'] ?? null) : null;\n        $c = (is_array($_v) && array_is_list($_v)) ? $_v : array();");

    // BaseExchange/Exchange public helper definitions stay intact
    const baseMod = buildModule ("return this.safeDict (d, 'k', {});", 'd: Dict');
    const baseMethods = phpPrinter.printClassMethods (baseMod, 'Base', { async: false }).join ('\n\n');
    assertHas (baseMethods, 'public function safe_bool(');
    assertHas (baseMethods, 'public function safe_dict(');
    assertHas (baseMethods, 'public function safe_list(');
});
