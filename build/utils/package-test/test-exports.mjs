// Validates that all file paths referenced in ccxt's package.json "exports"
// map actually exist in the installed package.
import assert from 'assert/strict';
import { readFileSync, existsSync, readdirSync } from 'fs';
import { createRequire } from 'module';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ccxtDir = resolve(__dirname, 'node_modules', 'ccxt');
const pkg = JSON.parse(readFileSync(resolve(ccxtDir, 'package.json'), 'utf8'));

let failed = false;

function checkPaths(obj, prefix) {
    for (const [key, value] of Object.entries(obj)) {
        if (value === null) {
            console.log(`[Exports] BLOCKED: ${prefix}.${key} -> null`);
        } else if (typeof value === 'string') {
            const fullPath = resolve(ccxtDir, value.includes('*') ? dirname(value.replace('*', 'x')) : value);
            if (!existsSync(fullPath) || (value.includes('*') && readdirSync(fullPath).length === 0)) {
                console.error(`[Exports] MISSING: ${prefix}.${key} -> ${value}`);
                failed = true;
            } else {
                console.log(`[Exports] OK: ${prefix}.${key} -> ${value}`);
            }
        } else if (typeof value === 'object') {
            checkPaths(value, `${prefix}.${key}`);
        }
    }
}

checkPaths(pkg.exports, 'exports');

if (failed) {
    process.exit(1);
}

const [{ default: Binance }, { default: BinancePro }, { default: Polymarket }, { Exchange }] = await Promise.all([
    import('ccxt/binance.js'),
    import('ccxt/pro/binance.js'),
    import('ccxt/prediction/polymarket.js'),
    import('ccxt/base/Exchange.js'),
]);
const binance = new Binance();
assert.ok(binance instanceof Exchange && binance.id === 'binance');
assert.equal(new BinancePro().has.ws, true);
assert.equal(new Polymarket().id, 'polymarket');
assert.ok(existsSync(createRequire(import.meta.url).resolve('ccxt/package.json')));
for (const blocked of ['ccxt/abstract/binance.js', 'ccxt/static_dependencies/dydx-v4-client/helpers.js', 'ccxt/test/tests.init.js', 'ccxt/pro/test/Exchange/test.watchTicker.js']) {
    await assert.rejects(() => import(blocked), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
}
console.log('[Exports] All paths and subpath exports valid');
