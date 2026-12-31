
import { ROUND_UP, ROUND_DOWN } from './number.js'
import { asFloat } from './type.js'
import { NotSupported } from '../errors.js'
import { Dict, Dictionary, int, Num } from '../types.js'

//-------------------------------------------------------------------------
// converts timeframe to seconds
const parseTimeframe = (timeframe: string | undefined): int => {
    if (timeframe === undefined) {
        throw new NotSupported ('timeframe is required');
    }
    const amount = asFloat (timeframe.slice (0, -1));
    const unit = timeframe.slice (-1);
    let scale: Num = undefined;

    if (unit === 'y') {
        scale = 60 * 60 * 24 * 365;
    } else if (unit === 'M') {
        scale = 60 * 60 * 24 * 30;
    } else if (unit === 'w') {
        scale = 60 * 60 * 24 * 7;
    } else if (unit === 'd') {
        scale = 60 * 60 * 24;
    } else if (unit === 'h') {
        scale = 60 * 60;
    } else if (unit === 'm') {
        scale = 60;
    } else if (unit === 's') {
        scale = 1;
    } else {
        throw new NotSupported ('timeframe unit ' + unit + ' is not supported');
    }

    return amount * scale;
};

const roundTimeframe = (timeframe: string, timestamp: number, direction = ROUND_DOWN) => {
    const amount = asFloat (timeframe.slice (0, -1));
    const unit = timeframe.slice (-1);
    if (((unit === 'w') || (unit === 'M') || (unit === 'y')) && (amount >= 1) && (Math.floor (amount) === amount)) {
        const date = new Date (timestamp);
        let rounded = timestamp;
        if (unit === 'w') {
            const day = date.getUTCDay ();
            const daysSinceMonday = (day + 6) % 7;
            const week = 7 * 24 * 60 * 60 * 1000;
            const monday = Date.UTC (date.getUTCFullYear (), date.getUTCMonth (), date.getUTCDate () - daysSinceMonday);
            const epochMonday = Date.UTC (1970, 0, 5);
            const weeksSinceEpochMonday = Math.floor ((monday - epochMonday) / week);
            const roundedWeeks = Math.floor (weeksSinceEpochMonday / amount) * amount;
            rounded = epochMonday + roundedWeeks * week;
            if (direction === ROUND_UP) {
                rounded += amount * week;
            }
        } else if (unit === 'M') {
            const monthsSinceYearZero = date.getUTCFullYear () * 12 + date.getUTCMonth ();
            const roundedMonths = Math.floor (monthsSinceYearZero / amount) * amount;
            const year = Math.floor (roundedMonths / 12);
            const month = roundedMonths % 12;
            rounded = Date.UTC (year, month, 1);
            if (direction === ROUND_UP) {
                rounded = Date.UTC (year, month + amount, 1);
            }
        } else {
            const year = Math.floor (date.getUTCFullYear () / amount) * amount;
            rounded = Date.UTC (year, 0, 1);
            if (direction === ROUND_UP) {
                rounded = Date.UTC (year + amount, 0, 1);
            }
        }
        return rounded;
    }
    const ms = parseTimeframe (timeframe) * 1000;
    // Get offset based on timeframe in milliseconds
    const offset = timestamp % ms;
    return timestamp - offset + ((direction === ROUND_UP) ? ms : 0);
};

const extractParams = (string: string): string[] => {
    /**
     * @ignore
     * @method
     * @param string usually a url path
     * @returns {[string]} all substrings surrounded by {} from parameter string
     */
    const re = /{([\w-]+)}/g;
    const matches: string[] = [];
    let match = re.exec (string);
    while (match) {
        matches.push (match[1]);
        match = re.exec (string);
    }
    return matches;
};

const implodeParams = (string: string | undefined, params: Dictionary<any> | any[]): string => {
    if (string === undefined) {
        return '';
    }
    if (!Array.isArray (params)) {
        const keys = Object.keys (params);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (!Array.isArray (params[key])) {
                string = string.replace ('{' + key + '}', params[key]);
            }
        }
    }
    return string;
};

function vwap (baseVolume: number, quoteVolume: number): Num {
    return ((baseVolume !== undefined) && (quoteVolume !== undefined) && (baseVolume > 0)) ? (quoteVolume / baseVolume) : undefined;
}

/*  ------------------------------------------------------------------------ */

function aggregate (bidasks: any[]) {

    const result: Dict = {}

    for (let i = 0; i < bidasks.length; i++) {
        const [ price, volume ] = bidasks[i];
        if (volume > 0) {
            result[price] = (result[price] || 0) + volume  // TODO: Element implicitly has an 'any' type because expression of type 'any' can't be used to index type '{}'.ts(7053)
        }
    }

    return Object.keys (result).map ((price) => [parseFloat (price), parseFloat (result[price])])  // TODO: Element implicitly has an 'any' type because expression of type 'string' can't be used to index type '{}',   No index signature with a parameter of type 'string' was found on type '{}'.ts(7053)
}

function selfIsDefined () {
    let selfIsDefined = false
    try {
        selfIsDefined = self !== undefined
    } catch (e) {
        selfIsDefined = false
    }
    return selfIsDefined
}

export {
    aggregate,
    parseTimeframe,
    roundTimeframe,
    implodeParams,
    extractParams,
    vwap,
    selfIsDefined
}

/*  ------------------------------------------------------------------------ */
