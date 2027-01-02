import assert from 'assert';
import { Exchange } from "../../../ccxt.js";
import { SIGNIFICANT_DIGITS, TICK_SIZE } from '../../base/functions/number.js';

async function testAfterConstruct (exchange: Exchange, skippedProperties: object) {
    if (!('networks' in skippedProperties)) {
        testOptionsNetworks (exchange, skippedProperties);
    }
    const allowedModes = [ SIGNIFICANT_DIGITS, TICK_SIZE ];
    assert (exchange.inArray (exchange.precisionMode, allowedModes), 'exchange.precisionMode should be either SIGNIFICANT_DIGITS or TICK_SIZE');
    return true;
}

function testOptionsNetworks (exchange: Exchange, skippedProperties: object) {
    if ('networks' in skippedProperties) {
        return;
    }
    const allowedUnifiedAliases = [ 'BTC', 'ERC20', 'ETH', 'TRX', 'TRC20', 'BRC20', 'CRONOS', 'CRC20', 'CRO', 'BEP20', 'BSC', 'HECO', 'HRC20', 'HT', 'OP', 'OPTIMISM', 'SOL', 'POLYGON', 'MATIC', 'CARDANO', 'ADA', 'ATOM', 'COSMOS' ];
    const networks = exchange.safeDict (exchange.options, 'networks');
    if (networks === undefined) {
        return;
    }
    assert (exchange.isDictionary (networks), 'exchange.options["networks"] is not a dict');
    const networkCodes = Object.keys (networks);
    const networkCodesLength = networkCodes.length;
    if (networkCodesLength === 0) {
        return;
    }
    assert ('networksById' in exchange.options, 'exchange.options["networksById"] is not set');
    assert (exchange.isDictionary (exchange.options['networksById']), 'exchange.options["networksById"] is not a dict');
    const networksById = exchange.safeDict (exchange.options, 'networksById', {});
    const collectedNetworkIds: string[] = [];
    const collectedNetworkCodes: string[] = [];
    for (let i = 0; i < networkCodesLength; i++) {
        const networkCode = networkCodes[i];
        const networkId = networks[networkCode];
        const isAlias = exchange.inArray (networkCode, allowedUnifiedAliases);
        if (!isAlias) {
            assert (!exchange.inArray (networkId, collectedNetworkIds), 'exchange.options["networks"] should not contain multiple non-unified networkCodes (in the list of unified-networks) with the same networkId: "' + networkId + '"');
        }
        collectedNetworkIds.push (networkId);
        const networkCodeLower = networkCode.toLowerCase ();
        assert (!exchange.inArray (networkCodeLower, collectedNetworkCodes), 'exchange.options["networks"] contains multiple networkCodes with the same networkCode "' + networkCode + '" in different uppercase/lowercase format');
        collectedNetworkCodes.push (networkCodeLower);
        const networkIdConverted = exchange.networkCodeToId (networkCode);
        assert (networkId === networkIdConverted, 'exchange.networkCodeToId ("' + networkCode + '")="' + networkIdConverted + '" does not match exchange.options["networks"]["' + networkCode + '"]="' + networkId + '"');
        assert (networkId in networksById, 'exchange.options["networksById"] does not contain networkId "' + networkId + '"');
        if (!isAlias) {
            assert (networksById[networkId] === networkCode, 'exchange.options["networksById"]["' + networkId + '"] value is not expected "' + networkCode + '", but: "' + networksById[networkId] + '"');
            const networkCodeConverted = exchange.networkIdToCode (networkIdConverted);
            assert (networkCode === networkCodeConverted, 'exchange.networkIdToCode ("' + networkId + '")="' + networkCodeConverted + '" does not match key "' + networkCode + '" of exchange.options["networks"]');
        }
    }
}

export default testAfterConstruct;
