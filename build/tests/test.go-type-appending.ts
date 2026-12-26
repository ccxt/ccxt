import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { extractTypesIR } from '../typesIR.js';
import goEmitter from '../typeEmitters/go.js';

test ('new Go types are appended with gofmt-compatible spacing and remain stable', () => {
    const root = fs.mkdtempSync (path.join (os.tmpdir (), 'ccxt-go-types-'));
    try {
        const files = [ 'exchange_types.go', 'exchange_prediction_types.go' ];
        const outputDir = path.join (root, 'go', 'v4');
        fs.mkdirSync (outputDir, { recursive: true });
        for (const file of files) {
            let contents = fs.readFileSync (path.join ('go', 'v4', file), 'utf8');
            if (file === 'exchange_types.go') {
                contents = contents.replace (/^type ADLEvent struct \{[^}]*\}\n+/m, '');
                contents = contents.replace (/^func NewADLEvent\(data map\[string\]any\) ADLEvent \{\n[\s\S]*?^\}\n*/m, '');
            }
            fs.writeFileSync (path.join (outputDir, file), contents);
        }
        const ir = extractTypesIR (path.join ('ts', 'src', 'base', 'types.ts'));
        const outputs = goEmitter.emit (ir, root);
        const types = outputs.find ((output) => output.path.endsWith ('exchange_types.go'));
        assert.ok (types);
        assert.ok (/\n\ntype ADLEvent struct \{/.test (types.contents));
        assert.ok (/\n\}\n\nfunc NewADLEvent\(/.test (types.contents));
        assert.ok (!/\n{3,}(?:type ADLEvent|func NewADLEvent)/.test (types.contents));
        for (const output of outputs) {
            fs.writeFileSync (path.join (root, output.path), output.contents);
        }
        const again = goEmitter.emit (ir, root);
        assert.equal (again.find ((output) => output.path.endsWith ('exchange_types.go'))?.contents, types.contents);
        const typesPath = path.join (outputDir, 'exchange_types.go');
        fs.writeFileSync (typesPath, types.contents.replace ('}\n\nfunc NewADLEvent(', '}\n\n\nfunc NewADLEvent('));
        const formatted = goEmitter.emit (ir, root);
        assert.equal (formatted.find ((output) => output.path.endsWith ('exchange_types.go'))?.contents, types.contents);
    } finally {
        fs.rmSync (root, { recursive: true, force: true });
    }
});
