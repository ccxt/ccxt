import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { generateRustSharedSessions, rustProRoot, sharedRustVenues } from '../generateRustWrappers.js';

test ('shared Pro root is deterministic and only aliases migrated venues', () => {
    const root = rustProRoot ();
    assert.equal (root, rustProRoot ());
    assert.match (root, /PLEASE DO NOT EDIT/);
    assert.match (root, /pub mod shared;/);
    for (const id of sharedRustVenues) {
        const type = id[0].toUpperCase () + id.slice (1);
        assert.ok (root.includes (`#[cfg(feature = "${id}")]\nmod shared_${id};`));
        assert.ok (root.includes (`pub type ${type} = shared::Shared<pro::${id}::${type}>;`));
    }
    assert.doesNotMatch (root, /pub type (Okx|Bybit)/);
});

test ('missing base or WS inputs fail before publishing root exports', () => {
    const root = fs.mkdtempSync (path.join (os.tmpdir (), 'ccxt-shared-inputs-'));
    try {
        assert.throws (() => generateRustSharedSessions (root), /generate REST, implicit API and WS ancestors first/);
        assert.equal (fs.existsSync (path.join (root, 'rust/ccxt-pro/src/lib.rs')), false);
    } finally {
        fs.rmSync (root, { recursive: true, force: true });
    }
});

test ('shared generation follows finalized WS cores, not the REST phase', () => {
    const source = fs.readFileSync (new URL ('../rustTranspiler.ts', import.meta.url), 'utf8');
    assert.match (source, /if \(ws && !child\) \{\s+generateRustSharedSessions \(\);/);
    const granular = fs.readFileSync (new URL ('../granular-rust-build.ts', import.meta.url), 'utf8');
    assert.ok (granular.includes ('[ ...positional, ...sharedRustVenues ]'));
    assert.ok (granular.indexOf ("run ('tsx ./build/rustTranspiler.ts --baseClass')") < granular.indexOf ('--ws ${wsIds'));
});
