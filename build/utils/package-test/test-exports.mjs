// Validates that all file paths referenced in ccxt's package.json "exports"
// map actually exist in the installed package.
import { readFileSync, existsSync, readdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ccxtDir = resolve(__dirname, 'node_modules', 'ccxt');
const pkg = JSON.parse(readFileSync(resolve(ccxtDir, 'package.json'), 'utf8'));

let failed = false;

function checkWildcard(pattern, label) {
    const starIdx = pattern.indexOf('*');
    const before = pattern.slice(0, starIdx);
    const after = pattern.slice(starIdx + 1);
    const lastSlash = before.lastIndexOf('/');
    const dirRel = lastSlash >= 0 ? before.slice(0, lastSlash) : '.';
    const filePrefix = lastSlash >= 0 ? before.slice(lastSlash + 1) : before;
    const dirPath = resolve(ccxtDir, dirRel);
    if (!existsSync(dirPath)) {
        console.error(`[Exports] MISSING DIR: ${label} -> ${pattern} (${dirRel})`);
        failed = true;
        return;
    }
    const matches = readdirSync(dirPath, { withFileTypes: true }).filter(
        (entry) => entry.isFile() && entry.name.startsWith(filePrefix) && entry.name.endsWith(after) && entry.name.length > filePrefix.length + after.length
    );
    if (matches.length === 0) {
        console.error(`[Exports] NO MATCHES: ${label} -> ${pattern}`);
        failed = true;
    } else {
        console.log(`[Exports] OK (${matches.length} files): ${label} -> ${pattern}`);
    }
}

function checkPaths(obj, prefix) {
    for (const [key, value] of Object.entries(obj)) {
        const label = `${prefix}.${key}`;
        if (value === null) {
            console.log(`[Exports] BLOCKED: ${label} -> null`);
        } else if (typeof value === 'string') {
            if (value.includes('*')) {
                checkWildcard(value, label);
            } else {
                const fullPath = resolve(ccxtDir, value);
                if (!existsSync(fullPath)) {
                    console.error(`[Exports] MISSING: ${label} -> ${value}`);
                    failed = true;
                } else {
                    console.log(`[Exports] OK: ${label} -> ${value}`);
                }
            }
        } else if (typeof value === 'object') {
            checkPaths(value, label);
        }
    }
}

checkPaths(pkg.exports, 'exports');

if (failed) {
    process.exit(1);
}
console.log('[Exports] All paths valid');
