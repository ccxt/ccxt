import { Dict, Dictionary, IndexType } from '../types.js';
declare const keys: {
    (o: object): string[];
    (o: {}): string[];
};
declare const values: (x: any[] | Dictionary<any>) => any[];
declare const index: (x: any[]) => Set<any>;
type KnownRecord<T> = string extends keyof T ? never : keyof T extends never ? never : T;
type OpenRecord<T> = unknown extends T ? never : string extends keyof T ? T : never;
declare const extend: {
    <T extends Dictionary<unknown>, U extends Dictionary<unknown>>(base: KnownRecord<T>, params: OpenRecord<U>): Dict & {
        [K in keyof T]: T[K] | U[string];
    };
    (...args: unknown[]): any;
};
declare const clone: (x: any) => any;
declare const ordered: (x: any[] | Dictionary<any>) => any[] | Dictionary<any>;
declare const unique: (x: any[]) => any[];
declare const arrayConcat: (a: any[], b: any[]) => any[];
declare const inArray: (needle: any, haystack: any[]) => boolean;
declare const toArray: (object: Dictionary<any> | any[] | undefined | null) => any[];
declare const isEmpty: (object: any[] | Dictionary<any> | null | undefined) => boolean;
declare const keysort: {
    <T extends Dictionary<unknown>>(x: T): {
        [K in keyof T as K extends string ? K : never]: T[K];
    } & Dict;
    (x: Dict | undefined, out?: Dict): Dict;
};
declare const sort: (array: string[] | any) => string[];
declare const groupBy: (x: Dictionary<any> | undefined, k: string, out?: Dictionary<any>) => Dictionary<any>;
declare const indexBy: (x: Dictionary<any> | undefined, k: IndexType, out?: Dictionary<any>) => Dictionary<any>;
declare const filterBy: (x: Dictionary<any> | undefined, k: string, value?: any, out?: Dictionary<any>[]) => Dictionary<any>[];
declare const sortBy: (array: any[], key: IndexType, descending?: boolean, defaultValue?: any, direction?: number) => any[];
declare const sortBy2: (array: any[], key1: IndexType, key2: IndexType, descending?: boolean, direction?: number) => any[];
declare const flatten: (x: any[], out?: any[]) => any[];
declare const pluck: (x: Dictionary<any>, k: any) => any[];
declare function omit<T extends Dictionary<any>>(x: T, ...args: any): T;
declare function omit(x: any, ...args: any): any;
declare const sum: (...xs: any[]) => any;
declare const deepExtend: {
    <T extends Dictionary<unknown>, U extends Dictionary<unknown>>(first: OpenRecord<T>, second: OpenRecord<U>): Dict;
    (...args: unknown[]): any;
};
declare const merge: (target: Dictionary<any>, ...args: any) => Dictionary<any>;
export { keys, values, extend, clone, index, ordered, unique, arrayConcat, inArray, toArray, isEmpty, sort, keysort, indexBy, groupBy, filterBy, sortBy, sortBy2, flatten, pluck, omit, sum, deepExtend, merge, };
