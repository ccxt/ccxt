import assert from 'assert';
import Precise from '../../base/Precise.js';

function testPrecise () {
    const w = '-1.123e-6';
    const x = '0.00000002';
    const y = '69696900000';
    const z = '0';
    const a = '1e8';
    const mulCases: any[] = [
        [ x, y, '1393.938' ], [ y, x, '1393.938' ], [ x, w, '-0.00000000000002246' ], [ w, x, '-0.00000000000002246' ],
        [ z, w, '0' ], [ z, x, '0' ], [ z, y, '0' ], [ w, z, '0' ], [ x, z, '0' ], [ y, z, '0' ],
        [ x, a, '2' ], [ a, x, '2' ], [ y, a, '6969690000000000000' ], [ a, y, '6969690000000000000' ],
        [ '0.1', '0.2', '0.02' ], [ '0.1', '0.3', '0.03' ], [ '10.00', '1.0', '10' ], [ '1000', '1', '1000' ],
        [ '0.500', '20.00', '10' ], [ '0.0', '0.00', '0' ], [ '1.23e2', '1e-2', '1.23' ], [ '1E8', '2', '200000000' ],
        [ '-1.5E-3', '2', '-0.003' ], [ '123456789012345678901234567890', '987654321', '121932631124828532112482853211126352690' ],
    ];
    for (let i = 0; i < mulCases.length; i++) {
        assert (Precise.stringMul (mulCases[i][0], mulCases[i][1]) === mulCases[i][2]);
    }
    const addCases: any[] = [
        [ x, y, '69696900000.00000002' ], [ y, x, '69696900000.00000002' ], [ x, w, '-0.000001103' ], [ w, x, '-0.000001103' ],
        [ z, w, '-0.000001123' ], [ z, x, '0.00000002' ], [ z, y, '69696900000' ], [ w, z, '-0.000001123' ],
        [ x, z, '0.00000002' ], [ y, z, '69696900000' ], [ '0.1', '0.2', '0.3' ], [ '0.000', '0', '0' ], [ '1e2', '1e-2', '100.01' ],
        [ '123456789012345678901234567890', '123456789012345678901234567890', '246913578024691357802469135780' ],
        [ '1', '1e-30', '1.000000000000000000000000000001' ], [ '1e-30', '1', '1.000000000000000000000000000001' ], [ '1e-30', '-1e-30', '0' ],
        [ '1', '1e-130', '1.0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001' ],
    ];
    for (let i = 0; i < addCases.length; i++) {
        assert (Precise.stringAdd (addCases[i][0], addCases[i][1]) === addCases[i][2]);
    }
    const subCases: any[] = [
        [ x, y, '-69696899999.99999998' ], [ y, x, '69696899999.99999998' ], [ x, w, '0.000001143' ], [ w, x, '-0.000001143' ],
        [ '0.3', '0.1', '0.2' ], [ '1', '1e-30', '0.999999999999999999999999999999' ], [ '1e-30', '1', '-0.999999999999999999999999999999' ],
        [ '1', '1e-130', '0.9999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999999' ],
    ];
    for (let i = 0; i < subCases.length; i++) {
        assert (Precise.stringSub (subCases[i][0], subCases[i][1]) === subCases[i][2]);
    }
    const div2Cases: any[] = [
        [ x, y, '0' ], [ y, x, '3484845000000000000' ], [ x, w, '-0.017809439002671415' ], [ w, x, '-56.15' ],
        [ y, a, '696.969' ], [ a, y, '0.001434784043479695' ], [ '1', '0', undefined ], [ '0', '0', undefined ],
        [ '0', '5', '0' ], [ '10', '4', '2.5' ], [ '-10', '4', '-2.5' ], [ '0.00000000000000000000000000001', '1', '0' ],
    ];
    for (let i = 0; i < div2Cases.length; i++) {
        assert (Precise.stringDiv (div2Cases[i][0], div2Cases[i][1]) === div2Cases[i][2]);
    }
    // 3-arg Precise.stringDiv (literal precision ints for Go variadic ...int)
    assert (Precise.stringDiv (x, y, 1) === '0' && Precise.stringDiv (x, y, 19) === '0.0000000000000000002' && Precise.stringDiv (x, y, 20) === '0.00000000000000000028');
    assert (Precise.stringDiv (x, y, 21) === '0.000000000000000000286' && Precise.stringDiv (x, y, 22) === '0.0000000000000000002869');
    assert (Precise.stringDiv (y, a, -1) === '690' && Precise.stringDiv (y, a, 0) === '696' && Precise.stringDiv (y, a, 1) === '696.9' && Precise.stringDiv (y, a, 2) === '696.96');
    assert (Precise.stringDiv ('1', '3', 5) === '0.33333' && Precise.stringDiv ('-1', '3', 5) === '-0.33333' && Precise.stringDiv ('-1.5', '1', 0) === '-1');
    assert (Precise.stringDiv ('-0.129', '1', 2) === '-0.12' && Precise.stringDiv ('-0.129', '-1', 2) === '0.12' && Precise.stringDiv ('-1.0000000000000000001', '1', 18) === '-1');
    assert (Precise.stringDiv ('1', '7', 25) === '0.1428571428571428571428571');
    // boundary around precomputed 10^n tables (128..130)
    assert (Precise.stringDiv ('1', '3', 128) === '0.33333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333');
    assert (Precise.stringDiv ('1', '3', 129) === '0.333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333');
    assert (Precise.stringDiv ('1', '3', 130) === '0.3333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333');
    const absNegCases: any[] = [
        [ '0', '0', '0' ], [ '-0', '0', '0' ], [ '-500.1', '500.1', '500.1' ], [ '213', '213', '-213' ], [ undefined, undefined, undefined ],
    ];
    for (let i = 0; i < absNegCases.length; i++) {
        assert (Precise.stringAbs (absNegCases[i][0]) === absNegCases[i][1]);
        assert (Precise.stringNeg (absNegCases[i][0]) === absNegCases[i][2]);
    }
    assert (Precise.stringAbs ('-1.23e-6') === '0.00000123');
    assert (Precise.stringNeg ('1.23e-6') === '-0.00000123');
    const modCases: any[] = [
        [ '57.123', '10', '7.123' ], [ '18', '6', '0' ], [ '10.1', '0.5', '0.1' ], [ '10000000', '5555', '1000' ],
        [ '5550', '120', '30' ], [ '1000000000.123', '7', '6.123' ], [ '7.5', '2.5', '0' ],
    ];
    for (let i = 0; i < modCases.length; i++) {
        assert (Precise.stringMod (modCases[i][0], modCases[i][1]) === modCases[i][2]);
    }
    const eqCases: any[] = [
        [ '1.0000', '1' ], [ '-0.0', '0' ], [ '-0.0', '0.0' ], [ '5.534000', '5.5340' ], [ '1.2300', '1.23' ], [ '1000', '1e3' ],
        // exponent outside small-int boxed caches (e.g. Java Integer -128..127)
        [ '0.00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001', '1e-200' ],
    ];
    for (let i = 0; i < eqCases.length; i++) {
        assert (Precise.stringEquals (eqCases[i][0], eqCases[i][1]));
    }
    const minMaxCases: any[] = [
        [ '1.0000', '2', '1', '2' ], [ '2', '1.2345', '1.2345', '2' ], [ '3.1415', '-2', '-2', '3.1415' ],
        [ '-3.1415', '-2', '-3.1415', '-2' ], [ '0.000', '-0.0', '0', '0' ],
    ];
    for (let i = 0; i < minMaxCases.length; i++) {
        assert (Precise.stringMin (minMaxCases[i][0], minMaxCases[i][1]) === minMaxCases[i][2]);
        assert (Precise.stringMax (minMaxCases[i][0], minMaxCases[i][1]) === minMaxCases[i][3]);
    }
    assert (Precise.stringMax ('1e3', '999.999') === '1000');
    assert (Precise.stringMin ('999.999', '1e3') === '999.999');
    // [ lhs, rhs, gt, ge, lt, le ]
    const cmpCases: any[] = [
        [ '1.0000', '2', false, false, true, true ], [ '2', '1.2345', true, true, false, false ],
        [ '3.1415', '-2', true, true, false, false ], [ '-3.1415', '-2', false, false, true, true ],
        [ '3.1415', '3.1415', false, true, false, true ],
    ];
    for (let i = 0; i < cmpCases.length; i++) {
        const c = cmpCases[i];
        assert (Precise.stringGt (c[0], c[1]) === c[2]);
        assert (Precise.stringGe (c[0], c[1]) === c[3]);
        assert (Precise.stringLt (c[0], c[1]) === c[4]);
        assert (Precise.stringLe (c[0], c[1]) === c[5]);
    }
    assert (Precise.stringGt ('3.14150000000000000000001', '3.1415'));
    assert (Precise.stringGe ('3.14150000000000000000001', '3.1415'));
    assert (Precise.stringLt ('3.1415', '3.14150000000000000000001'));
    assert (Precise.stringLe ('3.1415', '3.14150000000000000000001'));
    assert (Precise.stringGt ('1e3', '999.999'));
    assert (!Precise.stringLt ('1e-3', '0.001'));
    assert (Precise.stringGt ('1e-30', '9e-31'));
    assert (Precise.stringLt ('1e-30', '1.1e-30'));
    const orCases: any[] = [ [ '5', '3', '7' ], [ '10', '5', '15' ], [ '0', '0', '0' ], [ '7', '0', '7' ] ];
    for (let i = 0; i < orCases.length; i++) {
        assert (Precise.stringOr (orCases[i][0], orCases[i][1]) === orCases[i][2]);
    }
    const undefPairs: any[] = [ [ undefined, '1' ], [ '1', undefined ], [ undefined, undefined ] ];
    for (let i = 0; i < undefPairs.length; i++) {
        const p = undefPairs[i];
        assert (Precise.stringMul (p[0], p[1]) === undefined);
        assert (Precise.stringDiv (p[0], p[1]) === undefined);
        assert (Precise.stringAdd (p[0], p[1]) === undefined);
        assert (Precise.stringSub (p[0], p[1]) === undefined);
        assert (Precise.stringMod (p[0], p[1]) === undefined);
        assert (Precise.stringOr (p[0], p[1]) === undefined);
        assert (Precise.stringMin (p[0], p[1]) === undefined);
        assert (Precise.stringMax (p[0], p[1]) === undefined);
        assert (!Precise.stringEquals (p[0], p[1]));
        assert (!Precise.stringEq (p[0], p[1]));
        assert (!Precise.stringGt (p[0], p[1]));
        assert (!Precise.stringGe (p[0], p[1]));
        assert (!Precise.stringLt (p[0], p[1]));
        assert (!Precise.stringLe (p[0], p[1]));
    }
}

export default testPrecise;
