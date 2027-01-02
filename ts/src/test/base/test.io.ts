import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testIo () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleex' });
    const ms = exchange.milliseconds ();
    const tempDir = exchange.getTempDir ();
    assert (tempDir !== undefined && tempDir !== '', 'temp dir should not be empty');
    const filePath = tempDir + 'ccxt-test-io-' + ms.toString () + '.ccxtfile';
    const fileContent: string = 'hello world';
    assert (exchange.writeFile (filePath, fileContent), 'can not write file ' + filePath);
    assert (exchange.existsFile (filePath), 'file does not exist: ' + filePath);
    assert (exchange.readFile (filePath) === fileContent, 'file content mismatch');
}

export default testIo;
