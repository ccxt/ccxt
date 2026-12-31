
// ----------------------------------------------------------------------------

import { Dict, Dictionary, IndexType } from '../types.js';
import { isNumber, isDict, isArray, isObject } from './type.js';

// ----------------------------------------------------------------------------

const keys = Object.keys; // eslint-disable-line padding-line-between-statements
const values = (x: any[] | Dictionary<any>): any[] => ((!isArray (x)) ? Object.values (x) : x); // don't copy arrays if they're already arrays
const index = (x: any[]): Set<any> => new Set (values (x));
// With a known base and open parameters, keys survive but the parameters can overwrite their values.
type KnownRecord<T> = string extends keyof T ? never : keyof T extends never ? never : T;
type OpenRecord<T> = unknown extends T ? never : string extends keyof T ? T : never;
const hasOwn = (x: any, k: string): boolean => Object.prototype.hasOwnProperty.call (x, k);
// V8 makes a slow and large dictionary of an object that gets some 20 keys or more one by one or from Object.assign, object
// spread does not. It pays off for records only (they have an 'info' key), maps keyed by id are faster to assign.
// Spread copies an own '__proto__' as a plain key, an assignment sets the prototype.
const MAX_RECORD_KEYS = 64; // of the first argument, counting the keys of the second one as well costs more than it saves
const isRecord = (x: any): boolean => isObject (x) && ('info' in x) && (keys (x).length <= MAX_RECORD_KEYS) && !hasOwn (x, '__proto__');
const extend: {
    <T extends Dictionary<unknown>, U extends Dictionary<unknown>> (base: KnownRecord<T>, params: OpenRecord<U>): Dict & { [K in keyof T]: T[K] | U[string] };
    (...args: unknown[]): any;
} = (...args: any[]) => ((args.length === 2) && isRecord (args[0]) && isObject (args[1]) && !hasOwn (args[1], '__proto__'))
    ? { ...args[0], ...args[1] }
    : Object.assign ({}, ...args); // NB: side-effect free
const clone = (x: any) => (isArray (x) ? Array.from (x) : extend (x)); // clone arrays or objects

// ----------------------------------------------------------------------------

const ordered = (x: any[] | Dictionary<any>): any[] | Dictionary<any> => x; // a stub to keep assoc keys in order (in JS it does nothing, it's mostly for Python)

const unique = (x: any[]): any[] => Array.from (index (x));

const arrayConcat = (a: any[], b: any[]): any[] => a.concat (b);

// ------------------------------------------------------------------------

const inArray = (needle: any, haystack: any[]): boolean => haystack.includes (needle);

const toArray = (object: Dictionary<any> | any[] | undefined | null): any[] => {
    if ((object === undefined) || (object === null)) {
        return [];
    }
    return Object.values (object);
};

const isEmpty = (object: any[] | Dictionary<any> | null | undefined): boolean => {
    if (object === null || object === undefined) {
        return true;
    }
    if (Array.isArray (object)) {
        return object.length < 1;
    }
    if (isDict (object)) {
        return Object.keys (object).length < 1;
    }
    return false;
};

const keysort: {
    <T extends Dictionary<unknown>> (x: T): { [K in keyof T as K extends string ? K : never]: T[K] } & Dict;
    (x: Dict | undefined, out?: Dict): Dict;
} = (x: Dict | undefined, out: Dict = {}): Dict => {
    if (x === undefined) {
        return out;
    }
    for (const k of keys (x).sort ()) {
        out[k] = x[k];
    }
    return out;
};

const sort = (array: string[]| any): string[] => {
    const newArray = array.slice();
    newArray.sort();
    return newArray;
}

/*
    Accepts a map/array of objects and a key name to be used as an index:
    array = [
        { someKey: 'value1', anotherKey: 'anotherValue1' },
        { someKey: 'value2', anotherKey: 'anotherValue2' },
        { someKey: 'value3', anotherKey: 'anotherValue3' },
    ]
    key = 'someKey'
    Returns a map:
    {
        value1: { someKey: 'value1', anotherKey: 'anotherValue1' },
        value2: { someKey: 'value2', anotherKey: 'anotherValue2' },
        value3: { someKey: 'value3', anotherKey: 'anotherValue3' },
    }
*/

const groupBy = (x: Dictionary<any> | undefined, k: string, out: Dictionary<any> = {}): Dictionary<any> => {
    if (x === undefined) {
        return out;
    }
    for (const v of values (x)) {
        if (k in v) {
            const p = v[k];
            out[p] = out[p] || [];
            out[p].push (v);
        }
    }
    return out;
};

const indexBy = (x: Dictionary<any> | undefined, k: IndexType, out: Dictionary<any> = {}): Dictionary<any> => {
    if (x === undefined) {
        return out;
    }
    for (const v of values (x)) {
        if (k in v) {
            out[v[k]] = v;
        }
    }
    return out;
};

const filterBy = (x: Dictionary<any> | undefined, k: string, value: any = undefined, out: Dictionary<any>[] = []): Dictionary<any>[] => {
    if (x === undefined) {
        return out;
    }
    for (const v of values (x)) {
        if (v[k] === value) {
            out.push (v);
        }
    }
    return out;
};

const sortBy = (array: any[], key: IndexType, descending: boolean = false, defaultValue:any = 0, direction: number = descending ? -1 : 1): any[] => array.slice().sort ((a: Dictionary<any>, b: Dictionary<any>) => {
    const first = (key in a) ? a[key] : defaultValue;
    const second = (key in b) ? b[key] : defaultValue;
    if (first < second) {
        return -direction;
    } else if (first > second) {
        return direction;
    } else {
        return 0;
    }
});

const sortBy2 = (array: any[], key1: IndexType, key2: IndexType, descending: boolean = false, direction: number = descending ? -1 : 1): any[] => array.slice().sort ((a: Dictionary<any>, b: Dictionary<any>) => {
    if (a[key1] < b[key1]) {
        return -direction;
    } else if (a[key1] > b[key1]) {
        return direction;
    } else {
        if (a[key2] < b[key2]) {
            return -direction;
        } else if (a[key2] > b[key2]) {
            return direction;
        } else {
            return 0;
        }
    }
});

const flatten = function flatten (x: any[], out: any[] = []): any[] {

    for (const v of x) {
        if (isArray (v)) {
            flatten (v, out);
        } else {
            out.push (v);
        }
    }
    return out;
};

const pluck = (x: Dictionary<any>, k: any): any[] => values (x).filter ((v) => k in v).map ((v) => v[k]);

function omit<T extends Dictionary<any>> (x: T, ...args: any): T;
function omit (x: any, ...args: any): any;
function omit (x: Dictionary<any> | undefined, ...args: any): any {
    if (x === undefined) {
        return x;
    }
    if (!Array.isArray (x)) {

        const out = clone (x);

        for (const k of args) {
            if (isArray (k)) { // omit (x, ['a', 'b'])
                for (const kk of k) {
                    delete out[kk];
                }
            } else {
                delete out[k]; // omit (x, 'a', 'b')
            }
        }

        return out;
    }

    return x;
}

const sum = (...xs: any[]) => {

    const ns = xs.filter (isNumber); // leave only numbers

    return (ns.length > 0) ? ns.reduce ((a, b) => a + b, 0) : undefined;
};

const deepExtend: {
    <T extends Dictionary<unknown>, U extends Dictionary<unknown>> (first: OpenRecord<T>, second: OpenRecord<U>): Dict;
    (...args: unknown[]): any;
} = function (...args: any) {
    let result: any = null;
    let resultIsObject = false;
    let maxKeys = 0; // of one argument, a cheap estimate of the size of the result

    for (const arg of args) {
        if (arg !== null && typeof arg === 'object' && arg.constructor === Object) {
            // This is a plain object (even if empty) so set the return type.
            if (result === null || !resultIsObject) {
                result = {};
                resultIsObject = true;
            }

            // Skip actual merging if object is empty.
            const argKeys = Object.keys(arg).length;
            if (argKeys === 0) {
                continue;
            }
            maxKeys = Math.max (maxKeys, argKeys);

            for (const key in arg) {
                const value = arg[key];
                const current = result[key];
                
                if (current !== null && typeof current === 'object' && current.constructor === Object &&
                    value !== null && typeof value === 'object' && value.constructor === Object) {
                    result[key] = deepExtend(current, value);
                } else {
                    result[key] = value;
                }
            }
        } else {
            // arg is null or other non-object.
            result = arg;
            resultIsObject = false;
        }
    }

    // Copy a record of the size of a market out of dictionary mode, smaller ones are not in it and larger ones take too long to copy.
    // A '__proto__' key in an argument can have changed the prototype.
    if (resultIsObject && (maxKeys >= 20) && (maxKeys <= 40) && ('info' in result) && (Object.getPrototypeOf (result) === Object.prototype)) {
        return { ...result };
    }
    return result;
}

const merge = (target: Dictionary<any>, ...args: any): Dictionary<any> => {
    // doesn't overwrite defined keys with undefined
    const overwrite: Dictionary<any> = {};
    const merged = Object.assign ({}, ...args);
    const keys = Object.keys (merged);
    for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (target[key] === undefined) {
            overwrite[key] = merged[key];
        }
    }
    // eslint-disable-next-line
    return Object.assign ({}, target, overwrite)
};

export {
    keys
    , values
    , extend
    , clone
    , index
    , ordered
    , unique
    , arrayConcat

    // ------------------------------------------------------------------------

    , inArray
    , toArray
    , isEmpty

    // ------------------------------------------------------------------------
    , sort
    , keysort

    // ------------------------------------------------------------------------

    , indexBy

    // ------------------------------------------------------------------------

    , groupBy

    // ------------------------------------------------------------------------

    , filterBy

    // ------------------------------------------------------------------------
    // NB: MUTATES ARRAY!

    , sortBy

    , sortBy2

    // ------------------------------------------------------------------------

    , flatten

    // ------------------------------------------------------------------------

    , pluck

    // ------------------------------------------------------------------------

    , omit

    // ------------------------------------------------------------------------

    , sum

    // ------------------------------------------------------------------------

    , deepExtend

    // ------------------------------------------------------------------------

    , merge,

    // ----------------------------------------------------------------------------

};
