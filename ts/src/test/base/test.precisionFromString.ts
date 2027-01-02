import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testPrecisionFromString () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const cases: any[] = [
        [ '1e-4', 4 ], [ '1E-4', 4 ], [ '1e-8', 8 ], [ '2.5e-6', 6 ], [ '1e4', -4 ], [ '1e+4', -4 ],
        [ '0.0001', 4 ], [ '0.00001', 5 ], [ '0.1', 1 ], [ '0.01', 2 ], [ '0.00000001', 8 ], [ '0.0100', 2 ],
        [ '0.00100', 3 ], [ '1.0000', 0 ], [ '1', 0 ], [ '10', 0 ], [ '100', 0 ], [ '0.0', 0 ], [ '1.0', 0 ],
        [ '0.12345', 5 ], [ '-1e-4', 4 ], [ '-1E-05', 5 ], [ '-2.5e-6', 6 ], [ '-1e4', -4 ], [ '-1e+4', -4 ],
        [ '+1e-4', 4 ], [ '+1E+04', -4 ], [ '12.34e-5', 5 ], [ '-12.34e-5', 5 ], [ '+12.34E+04', -4 ],
        [ '-.5E-04', 4 ], [ '-1e0', 0 ], [ '-0.00100', 3 ], [ '1e0', 0 ], [ '1E+00', 0 ], [ '1e-0', 0 ],
        [ '-8e-8', 8 ], [ '-8E-08', 8 ],
    ];
    for (let i = 0; i < cases.length; i++) {
        assert (exchange.precisionFromString (cases[i][0]) === cases[i][1]);
    }
}

export default testPrecisionFromString;
