import assert from 'assert';
import { Exchange } from "../../../../ccxt.js";
import Precise from '../../../base/Precise.js';
import testSharedMethods from './test.sharedMethods.js';
import type { Dict } from '../../../base/types.js';

function testBalance (exchange: Exchange, skippedProperties: object, method: string, entry: object) {
    const format = { 'free': {}, 'used': {}, 'total': {}, 'info': {} };
    testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format);
    const logText = testSharedMethods.logTemplate (exchange, method, entry);
    const totalDict = exchange.safeDict (entry, 'total', {});
    const freeDict = exchange.safeDict (entry, 'free', {});
    const usedDict = exchange.safeDict (entry, 'used', {});
    const codesTotal = Object.keys (totalDict);
    const codesFree = Object.keys (freeDict);
    const codesUsed = Object.keys (usedDict);
    testSharedMethods.assertNonEmtpyArray (exchange, skippedProperties, method, codesTotal, 'total');
    testSharedMethods.assertNonEmtpyArray (exchange, skippedProperties, method, codesFree, 'free');
    testSharedMethods.assertNonEmtpyArray (exchange, skippedProperties, method, codesUsed, 'used');
    const allCodes = exchange.arrayConcat (exchange.arrayConcat (codesTotal, codesFree), codesUsed);
    assert ((codesTotal.length === codesFree.length) || (codesTotal.length === codesUsed.length), 'free and total and used codes have different lengths' + logText);
    for (let i = 0; i < allCodes.length; i++) {
        const code = allCodes[i];
        assert (code in totalDict, 'code ' + code + ' not in total' + logText);
        assert (code in freeDict, 'code ' + code + ' not in free' + logText);
        assert (code in usedDict, 'code ' + code + ' not in used' + logText);
        const total = exchange.safeString ((entry as Dict)['total'], code);
        const free = exchange.safeString ((entry as Dict)['free'], code);
        const used = exchange.safeString ((entry as Dict)['used'], code);
        assert (total !== undefined, 'total is undefined' + logText);
        assert (free !== undefined, 'free is undefined' + logText);
        assert (used !== undefined, 'used is undefined' + logText);
        assert (Precise.stringGe (total, '0'), 'total is not positive' + logText);
        assert (Precise.stringGe (free, '0'), 'free is not positive' + logText);
        assert (Precise.stringGe (used, '0'), 'used is not positive' + logText);
        assert (Precise.stringEq (total, Precise.stringAdd (free, used)), 'free and used do not sum to total' + logText);
    }
}

export default testBalance;
