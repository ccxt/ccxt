import assert from 'node:assert/strict';
import test from 'node:test';
import { createInMemoryIRProgram, lowerSourceFile, PhpPrinter } from '../ir/index.js';

test ('PHP base methods qualify the websocket Client type', () => {
    const source = `
        class Client {}
        export default class BaseExchange {
            handleEvents (client: Client): Client { return client; }
        }`;
    const { checker, sourceFile } = createInMemoryIRProgram (source, 'base.ts');
    const mod = lowerSourceFile (sourceFile, checker, { strict: false });
    const printer = new PhpPrinter ();
    for (const asyncMode of [ false, true ]) {
        const output = printer.printClassMethods (mod, 'BaseExchange', { async: asyncMode }).join ('\n');
        assert.match (output, /\\ccxt\\pro\\Client \$client/);
        assert.match (output, /: \\ccxt\\pro\\Client/);
    }
    const wsOutput = printer.printClassMethods ({ ...mod, isWs: true }, 'BaseExchange', { async: false }).join ('\n');
    assert.match (wsOutput, /Client \$client/);
    assert.doesNotMatch (wsOutput, /\\ccxt\\pro\\Client/);
});
