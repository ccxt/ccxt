import { Precise } from '../Precise.js';

// NB: options are passed as named constants, not an options object:
//         decimalToPrecision ('123.456', ROUND, 2, DECIMAL_PLACES)
// object options are hard to port across languages and cost performance in this hot path

const TRUNCATE = 0;                // rounding mode
const ROUND = 1;
const ROUND_UP = 2;
const ROUND_DOWN = 3;
const DECIMAL_PLACES = 2;        // digits counting mode
const SIGNIFICANT_DIGITS = 3;
const TICK_SIZE = 4;
const NO_PADDING = 5;             // zero-padding mode
const PAD_WITH_ZERO = 6;
const precisionConstants = {
    ROUND,
    TRUNCATE,
    ROUND_UP,
    ROUND_DOWN,
    DECIMAL_PLACES,
    SIGNIFICANT_DIGITS,
    TICK_SIZE,
    NO_PADDING,
    PAD_WITH_ZERO,
};

const assert = (x: any, y: string | undefined = undefined) => { if (!x) throw new Error (y || 'assertion failed'); };

/*  ------------------------------------------------------------------------ */

// See https://stackoverflow.com/questions/1685680/how-to-avoid-scientific-notation-for-large-numbers-in-javascript for discussion

function numberToString (x: number | string): string;
function numberToString (x: any): string | undefined;
function numberToString (x: any): string | undefined { // avoids scientific notation for too large and too small numbers
    if (x === undefined) return undefined;
    if (typeof x !== 'number') {
        const str = x.toString ();
        // expand scientific-notation strings such as '1e-8', which is what
        // (1e-8).toString() produces in JS and what callers pass as amounts;
        // the digit string is shifted as-is, so no precision is lost
        const match = str.match (/^(-?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/);
        if (match === null) return str;
        const sign = match[1];
        const digits = match[2] + (match[3] || '');
        const point = match[2].length + parseInt (match[4]);
        if (/^0+$/.test (digits)) {
            return '0'; // no negative zero, matching numberToString (-0)
        }
        if (point <= 0) {
            return sign + '0.' + '0'.repeat (-point) + digits;
        }
        const integer = (point >= digits.length) ? digits + '0'.repeat (point - digits.length) : digits.slice (0, point);
        const fraction = (point >= digits.length) ? '' : '.' + digits.slice (point);
        // strip leading zeros from the integer part, keeping a single 0 ('0.5e1' -> '5')
        return sign + integer.replace (/^0+(?=\d)/, '') + fraction;
    }
    const s = x.toString ();
    if (s.indexOf ('e') < 0) return s; // fast path: nothing to expand without scientific notation
    if (Math.abs (x) < 1.0) {
        const n_e = s.split ('e-');
        const n = n_e[0].replace ('.', '');
        const e = parseInt (n_e[1]);
        const neg = (s[0] === '-');
        if (e) {
            x = (neg ? '-' : '') + '0.' + (new Array (e)).join ('0') + n.substring (neg as any);
            return x;
        }
    } else {
        const parts = s.split ('e');
        if (parts[1]) {
            let e = parseInt (parts[1]);
            const m = parts[0].split ('.');
            let part = '';
            if (m[1]) {
                e -= m[1].length;
                part = m[1];
            }
            return m[0] + part + (new Array (e + 1)).join ('0');
        }
    }
    return s;
}

//-----------------------------------------------------------------------------
// expects non-scientific notation

const truncate_regExpCache: any[] = [];
// Enough places for the quotient to reach the last tick exactly: a tick is at
// most 18 decimals and the widest amount the exchanges quote is 18 more.
const TICK_QUOTIENT_DIGITS = 36;

const stripDecimals = (value: string): string => {
    if (value.indexOf ('.') < 0) {
        return value;
    }
    let end = value.length;
    while ((end > 0) && (value[end - 1] === '0')) {
        end--;
    }
    if ((end > 0) && (value[end - 1] === '.')) {
        end--;
    }
    const stripped = value.slice (0, end);
    return (stripped === '') ? '0' : stripped;
};

const padDecimals = (value: string, places: number): string => {
    if (places <= 0) {
        const point = value.indexOf ('.');
        return (point < 0) ? value : value.slice (0, point);
    }
    const point = value.indexOf ('.');
    const whole = (point < 0) ? value : value.slice (0, point);
    const fraction = (point < 0) ? '' : value.slice (point + 1);
    return whole + '.' + (fraction + '0'.repeat (places)).slice (0, places);
};

const truncate_to_string = (num: number | string, precision = 0) => {
    num = numberToString (num) as string;
    if (precision > 0) {
        const re = truncate_regExpCache[precision] || (truncate_regExpCache[precision] = new RegExp ('([-]*\\d+\\.\\d{' + precision + '})(\\d)'));
        const [ , result ] = num.toString ().match (re) || [ null, num ];
        return result.toString ();
    }
    return parseInt (num).toString ();
};
const truncate = (num: number | string, precision = 0): number => parseFloat (truncate_to_string (num, precision));

function precisionFromString (str: string | undefined): number {
    if (str === undefined) {
        return 0;
    }
    // support string formats like '1e-4'
    let exponentIndex = str.indexOf ('e');
    if (exponentIndex < 0) {
        exponentIndex = str.indexOf ('E');
    }
    if (exponentIndex >= 0) {
        return 0 - parseInt (str.slice (exponentIndex + 1));
    }
    // support integer formats (without dot) like '1', '10' etc [Note: bug in decimalToPrecision, so this should not be used atm]
    // if (str.indexOf ('.') === -1) {
    //     return str.length * -1
    // }
    // default strings like '0.0001'
    // equivalent to str.replace (/0+$/g, '').split ('.') but without the intermediate allocations
    let dot = -1;
    let secondDot = -1;
    let lastNonZero = -1;
    const strLength = str.length;
    for (let i = 0; i < strLength; i++) {
        const c = str.charCodeAt (i);
        if (c !== 48) {              // '0'
            lastNonZero = i;
            if (c === 46) {          // '.'
                if (dot < 0) {
                    dot = i;
                } else if (secondDot < 0) {
                    secondDot = i;
                }
            }
        }
    }
    if (dot < 0) {
        return 0
    }
    return ((secondDot < 0) ? (lastNonZero + 1) : secondDot) - dot - 1
}

/*  ------------------------------------------------------------------------ */

const decimalToPrecision = (
    x: string | number | undefined,
    roundingMode: number,
    numPrecisionDigits: any,
    countingMode: number = DECIMAL_PLACES,
    paddingMode: number = NO_PADDING
): string => {
    return _decimalToPrecision (x, roundingMode, numPrecisionDigits, countingMode, paddingMode);
}

const _decimalToPrecision = (x: any, roundingMode: number, numPrecisionDigits: any, countingMode: number = DECIMAL_PLACES, paddingMode: number = NO_PADDING): string => {
    assert (numPrecisionDigits !== undefined, 'numPrecisionDigits should not be undefined');

    if (typeof numPrecisionDigits === 'string') {
        numPrecisionDigits = parseFloat (numPrecisionDigits)
    }
    assert (Number.isFinite (numPrecisionDigits), 'numPrecisionDigits has an invalid number');
    if (countingMode === TICK_SIZE) {
        assert (numPrecisionDigits > 0, 'negative or zero numPrecisionDigits can not be used with TICK_SIZE precisionMode');
    } else {
        assert (Number.isInteger (numPrecisionDigits), 'numPrecisionDigits must be an integer with DECIMAL_PLACES or SIGNIFICANT_DIGITS precisionMode');
    }

    assert((roundingMode === ROUND) || (roundingMode === TRUNCATE), 'invalid roundingMode provided');
    assert(countingMode === DECIMAL_PLACES || countingMode === SIGNIFICANT_DIGITS || countingMode === TICK_SIZE, 'invalid countingMode provided');
    assert(paddingMode === NO_PADDING || paddingMode === PAD_WITH_ZERO, 'invalid paddingMode provided');
    // end of checks

    if (numPrecisionDigits < 0) {
        const toNearest = Math.pow (10, -numPrecisionDigits);
        if (roundingMode === ROUND) {
            return (toNearest * parseFloat (_decimalToPrecision (x / toNearest, roundingMode, 0, countingMode, paddingMode))).toString ();
        }
        if (roundingMode === TRUNCATE) {
            return (x - (x % toNearest)).toString ();
        }
    }
    /*  handle tick size */
    if (countingMode === TICK_SIZE) {
        const precisionDigitsString = _decimalToPrecision (numPrecisionDigits, ROUND, 22, DECIMAL_PLACES, NO_PADDING);
        const newNumPrecisionDigits = precisionFromString (precisionDigitsString);
        
        if (roundingMode === TRUNCATE) {
            // The tick step stays in decimal strings. A float64 round trip prints a
            // result under 1e-6 as '1e-8', which decimalToPrecision itself then
            // rejects, and drops digits above 2^53.
            const tickString = numberToString (numPrecisionDigits);
            const xString = numberToString (x);
            // stringDiv answers undefined on a zero tick, which the caller reaches
            // through a market whose precision is missing rather than through a price.
            const quotient = Precise.stringDiv (xString, tickString, TICK_QUOTIENT_DIGITS);
            if (quotient === undefined) {
                return '0';
            }
            const point = quotient.indexOf ('.');
            let ticks = (point < 0) ? quotient : quotient.slice (0, point);
            if ((ticks === '') || (ticks === '-')) {
                ticks = '0';
            }
            let result = Precise.stringMul (ticks, tickString) as string;
            if (paddingMode === PAD_WITH_ZERO) {
                result = padDecimals (result, newNumPrecisionDigits);
            } else {
                result = stripDecimals (result);
            }
            return (result === '-0') ? '0' : result;
        }
        let missing = x % numPrecisionDigits;
        // See: https://github.com/ccxt/ccxt/pull/6486
        missing = Number (_decimalToPrecision (missing, ROUND, 8, DECIMAL_PLACES, NO_PADDING));
        const fpError = _decimalToPrecision (missing / numPrecisionDigits, ROUND, Math.max (newNumPrecisionDigits, 8), DECIMAL_PLACES, NO_PADDING);
        if (precisionFromString (fpError) !== 0) {
            if (roundingMode === ROUND) {
                if (x > 0) {
                    if (missing >= numPrecisionDigits / 2) {
                        x = x - missing + numPrecisionDigits;
                    } else {
                        x = x - missing;
                    }
                } else {
                    // missing has the sign of x here
                    if (missing > -numPrecisionDigits / 2) {
                        x = Number (x) - missing;
                    } else {
                        x = Number (x) - missing - numPrecisionDigits;
                    }
                }
            }
        }
        return _decimalToPrecision (x, ROUND, newNumPrecisionDigits, DECIMAL_PLACES, paddingMode);
    }

    /*  Convert to a string (if needed), skip leading minus sign (if any)   */

    const str = numberToString (x) as string;
    const isNegative = str[0] === '-';
    const strStart = isNegative ? 1 : 0;
    const strEnd = str.length;

    /*  Find the dot position in the source buffer   */

    for (var strDot = 0; strDot < strEnd; strDot++) {
        if (str[strDot] === '.') break;
    }
    const hasDot = strDot < str.length;

    /*  Char code constants         */

    const DOT = 46;
    const ZERO = 48;
    const ONE = (ZERO + 1);
    const FIVE = (ZERO + 5);
    const NINE = (ZERO + 9);

    /*  For -123.4567 the `chars` array will hold 01234567 (leading zero is reserved for rounding cases when 099 → 100)    */

    const chars = new Uint8Array ((strEnd - strStart) + (hasDot ? 0 : 1));
    chars[0] = ZERO;

    /*  Validate & copy digits, determine certain locations in the resulting buffer  */

    let afterDot = chars.length;
    let digitsStart = -1;                // significant digits
    let digitsEnd = -1;
    for (var i = 1, j = strStart; j < strEnd; j++, i++) {
        const c = str.charCodeAt (j);
        if (c === DOT) {
            afterDot = i--;
        } else if ((c < ZERO) || (c > NINE)) {
            throw new Error (`${str}: invalid number (contains an illegal character '${str[i - 1]}')`);
        } else {
            chars[i] = c;
            if ((c !== ZERO) && (digitsStart < 0)) digitsStart = i;
        }
    }
    if (digitsStart < 0) digitsStart = 1;

    /*  Determine the range to cut  */

    let precisionStart = (countingMode === DECIMAL_PLACES) ? afterDot      // 0.(0)001234567
        : digitsStart;   // 0.00(1)234567
    let precisionEnd = precisionStart
                       + numPrecisionDigits;

    /*  Reset the last significant digit index, as it will change during the rounding/truncation.   */

    digitsEnd = -1;

    // Perform rounding/truncation per digit, from digitsEnd to digitsStart, by using the following
    //  algorithm (rounding 999 → 1000, as an example):
    //
    //      step  =          i=3      i=2      i=1      i=0
    //
    //      chars =         0999     0999     0900     1000
    //      memo  =         ---0     --1-     -1--     0---

    let allZeros = true;
    let signNeeded = isNegative;
    for (let i = chars.length - 1, memo = 0; i >= 0; i--) {
        let c = chars[i];
        if (i !== 0) {
            c += memo;
            if (i >= (precisionStart + numPrecisionDigits)) {
                const ceil = (roundingMode === ROUND)
                             && (c >= FIVE)
                            && !((c === FIVE) && memo); // prevents rounding of 1.45 to 2
                c = ceil ? (NINE + 1) : ZERO;
            }
            if (c > NINE) {
                c = ZERO; memo = 1;
            } else memo = 0;
        } else if (memo) c = ONE; // leading extra digit (0900 → 1000)
        chars[i] = c;
        if (c !== ZERO) {
            allZeros = false;
            digitsStart = i;
            digitsEnd = (digitsEnd < 0) ? (i + 1) : digitsEnd;
        }
    }

    /*  Update the precision range, as `digitsStart` may have changed... & the need for a negative sign if it is only 0    */

    if (countingMode === SIGNIFICANT_DIGITS) {
        precisionStart = digitsStart;
        precisionEnd = precisionStart + numPrecisionDigits;
    }
    if (allZeros) {
        signNeeded = false;
    }

    /*  Determine the input character range     */

    const readStart = ((digitsStart >= afterDot) || allZeros) ? (afterDot - 1) : digitsStart; // 0.000(1)234  ----> (0).0001234
    const readEnd = (digitsEnd < afterDot) ? (afterDot) : digitsEnd;   // 12(3)000     ----> 123000( )

    /*  Compute various sub-ranges       */

    const nSign = (signNeeded ? 1 : 0);                // (-)123.456
    const nBeforeDot = (nSign + (afterDot - readStart));    // (-123).456
    const nAfterDot = Math.max (readEnd - afterDot, 0);             // -123.(456)
    const actualLength = (readEnd - readStart);               // -(123.456)
    const desiredLength = (paddingMode === NO_PADDING)
        ? (actualLength)                // -(123.456)
        : (precisionEnd - readStart);    // -(123.456    )
    const pad = Math.max (desiredLength - actualLength, 0);   //  -123.456(    )
    const padStart = (nBeforeDot + 1 + nAfterDot);        //  -123.456( )
    const padEnd = (padStart + pad);                    //  -123.456     ( )
    const isInteger = (nAfterDot + pad) === 0;             //  -123

    /*  Build the output string from characters    */

    let out = signNeeded ? '-' : '';                                                                // -     minus sign
    for (i = nSign, j = readStart; i < nBeforeDot; i++, j++) out += String.fromCharCode (chars[j]);  // 123   before dot
    if (!isInteger) out += '.';       // .     dot
    for (i = nBeforeDot + 1, j = afterDot; i < padStart; i++, j++) out += String.fromCharCode (chars[j]);  // 456   after dot
    for (i = padStart; i < padEnd; i++) out += '0';      // 000   padding

    return out;
};

function omitZero (stringNumber: string | undefined) {
    try {
        if (stringNumber === undefined || stringNumber === '') {
            return undefined;
        }
        if (parseFloat (stringNumber) === 0) {
            return undefined;
        }
        return stringNumber;
    } catch (e) {
        return stringNumber;
    }
}

/*  ------------------------------------------------------------------------ */

export {
    numberToString,
    precisionFromString,
    decimalToPrecision,
    truncate_to_string,
    truncate,
    omitZero,
    precisionConstants,
    ROUND,
    TRUNCATE,
    ROUND_UP,
    ROUND_DOWN,
    DECIMAL_PLACES,
    SIGNIFICANT_DIGITS,
    TICK_SIZE,
    NO_PADDING,
    PAD_WITH_ZERO,
};

/*  ------------------------------------------------------------------------ */
