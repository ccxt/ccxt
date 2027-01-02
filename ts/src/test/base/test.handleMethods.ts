// AUTO_TRANSPILE_ENABLED

import assert from 'assert';
import ccxt from '../../../ccxt.js';

function helperTestHandleMarketTypeAndParams () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange', 'options': { 'defaultType': 'option', 'fetchX': { 'defaultType': 'valueFromMethodOptions' } } });
    const initialParams = { 'defaultType': 'valueFromParam' };
    const market = exchange.safeMarket ('TEST1/TEST2');
    market['type'] = 'spot';
    const [ marketType1, params1 ] = exchange.handleMarketTypeAndParams ('fetchX', market, initialParams, 'valueDefault');
    assert (('defaultType' in initialParams) && !('defaultType' in params1) && marketType1 === 'valueFromParam');
    const [ marketType2, params2 ] = exchange.handleMarketTypeAndParams ('fetchX', market, {}, 'valueDefault');
    assert (marketType2 === 'spot');
    const [ marketType3, params3 ] = exchange.handleMarketTypeAndParams ('fetchX', undefined, {}, 'valueDefault');
    assert (marketType3 === 'valueDefault');
    const [ marketType4, params4 ] = exchange.handleMarketTypeAndParams ('fetchX', undefined, {});
    assert (marketType4 === 'valueFromMethodOptions');
    const [ marketType5, params5 ] = exchange.handleMarketTypeAndParams ('fetchY', undefined, {}, undefined);
    assert (marketType5 === 'option');
    exchange.options['defaultType'] = undefined;
    const [ marketType6, params6 ] = exchange.handleMarketTypeAndParams ('fetchY', undefined, {}, undefined);
    assert (marketType6 === 'spot');
    assert (params1 !== undefined || params2 !== undefined || params3 !== undefined || params4 !== undefined || params5 !== undefined || params6 !== undefined);
}

function helperTestHandleTypedOptions () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange', 'options': { 'marginMode': 'isolated', 'fetchX': { 'uta': true, 'boolString': 'false', 'boolNumber': 1 } } });
    const [ marginMode, params1 ] = exchange.handleMarginModeAndParams ('fetchX', {}, 'cross');
    assert (marginMode === 'isolated');
    const [ uta, params2 ] = exchange.handleOptionBoolAndParams ({}, 'fetchX', 'uta', false);
    assert (uta);
    const [ absent, params3 ] = exchange.handleOptionStringAndParams ({}, 'fetchX', 'absentKey', 'fallback');
    assert (absent === 'fallback');
    const [ fromParams, params4 ] = exchange.handleOptionStringAndParams ({ 'absentKey': 'p' }, 'fetchX', 'absentKey', 'fallback');
    assert (fromParams === 'p' && !('absentKey' in params4));
    const [ boolString, params5 ] = exchange.handleOptionBoolAndParams ({}, 'fetchX', 'boolString', true);
    assert (boolString === false);
    const [ boolNumber, params6 ] = exchange.handleOptionBoolAndParams ({ 'boolNumber': 1 }, 'fetchX', 'boolNumber', false);
    assert (boolNumber === true && !('boolNumber' in params6));
    let caught = false;
    try {
        exchange.checkOptionBool ('fetchX', 'wrongBool', 'yes');
    } catch (error) {
        caught = true;
    }
    assert (caught, 'a non-boolean option should have thrown');
    assert (params5 !== undefined);
    assert (params1 !== undefined || params2 !== undefined || params3 !== undefined);
}

function testHandleMethods () {
    helperTestHandleMarketTypeAndParams ();
    helperTestHandleTypedOptions ();
}

export default testHandleMethods;
