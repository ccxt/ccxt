// ----------------------------------------------------------------------------
import fs from 'fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'url';
import ccxt, { Exchange } from '../../ccxt.js';
import errorsHierarchy from '../base/errorHierarchy.js';
import { unCamelCase } from '../base/functions/string.js';
import { Dict } from '../base/types.js';

const DIR_NAME = path.dirname (fileURLToPath (import.meta.url)) + path.sep;
const LOG_CHARS_LENGTH = 10000;
const PROXY_TEST_FILE_NAME = 'proxies';
export const exceptionMessage = (exc: any) => '[' + exc.constructor.name + '] ' + exc.stack.slice (0, LOG_CHARS_LENGTH);
const failOnUnhandled = (e: any) => { throw new Error ('[TEST_FAILURE] ' + exceptionMessage (e)); };
process.on ('uncaughtException', failOnUnhandled);
process.on ('unhandledRejection', failOnUnhandled);

export const { AuthenticationError, NotSupported, ExchangeError, InvalidProxySettings, ExchangeNotAvailable, OperationFailed, OnMaintenance } = ccxt;

const argv = process.argv.slice (2);
export const argvExchange = argv.filter ((x: string) => !x.includes ('--'))[0];
export const argvSymbol = argv.find ((x: string) => x.includes ('/'));
export const argvMethod = argv.find ((x: string) => x.includes ('()'));
export const getCliArgValue = (arg: string) => process.argv.includes (arg) || false;

const fileParts = import.meta.url.split ('.');
export const EXT = fileParts[fileParts.length - 1];
export const LANG = 'JS';
const ROOT_DIR = path.resolve (DIR_NAME, '..', '..', '..') + path.sep;
export const ENV_VARS = process.env;
export const NEW_LINE = '\n';

export const dump = (...args: any[]) => { console.log (...args); };
export const jsonParse = (elem: any) => JSON.parse (elem);
export const jsonStringify = (elem: any) => JSON.stringify (elem, (k, v) => (v === undefined ? null : v));
export const convertAscii = (input: any) => input;
export const ioFileExists = (filePath: string) => fs.existsSync (filePath);
export const ioFileRead = (filePath: string, decode = true) => {
    const content = fs.readFileSync (filePath, 'utf8');
    return decode ? JSON.parse (content) : content;
};
export const ioDirRead = (dirPath: string) => fs.readdirSync (dirPath);
export const callMethodSync = async (testFiles: any, methodName: string, exchange: any, skippedProperties: object, args: any[]) => ({});
export const callMethod = async (testFiles: any, methodName: string, exchange: any, skippedProperties: object, args: any[]) => await testFiles[methodName] (exchange, skippedProperties, ...args);
export const callExchangeMethodDynamically = async (exchange: Exchange, methodName: string, args: any) => await exchange[methodName] (...args);
export const callExchangeMethodDynamicallySync = (exchange: Exchange, methodName: string, args: any) => {
    throw new Error ("This function shouldn't be called, only async functions apply here");
};
export const callOverridenMethod = async (exchange: any, methodName: string, args: any[]) => await callExchangeMethodDynamically (exchange, methodName, args);
export const getRootException = (exc: any) => exc;
export const exitScript = (code = 0) => { process.exit (code); };
export const getExchangeProp = (exchange: any, prop: string, defaultValue: any = undefined) => (prop in exchange) ? exchange[prop] : defaultValue;
export const setExchangeProp = (exchange: any, prop: string, value: any) => {
    exchange[prop] = value;
    exchange[unCamelCase (prop)] = value;
};

export function initExchange (exchangeId: string, args: any, isWs = false): Exchange {
    const prediction: Dict = ccxt.prediction;
    if ((prediction !== undefined) && (exchangeId in prediction) && (getCliArgValue ('--prediction') || !(exchangeId in ccxt))) {
        return new prediction[exchangeId] (args);
    }
    return new ((isWs ? ccxt.pro : ccxt) as Dict)[exchangeId] (args);
}

const importTestFile = async (filePath: string) => (await import (pathToFileURL (filePath + '.js') as any) as any)['default'];
export const getTestFilesSync = (properties: string[], ws = false) => ({});

export async function getTestFiles (properties: string[], ws = false) {
    const targetPath = ws ? DIR_NAME + '../pro/test/' : DIR_NAME;
    const tests: Dict = {};
    const groups: [ string, string[] ][] = [
        [ targetPath + 'Exchange/test.', properties.concat ([ PROXY_TEST_FILE_NAME, 'features' ]) ],
        [ targetPath + '/base/errors/test.', Object.keys (errorsHierarchy) ],
    ];
    for (const [ prefix, names ] of groups) {
        for (const testName of names) {
            const filePathWoExt = prefix + testName;
            if (ioFileExists (filePathWoExt + '.' + EXT)) {
                tests[testName] = await importTestFile (filePathWoExt);
            }
        }
    }
    return tests;
}

export function setFetchResponse (exchange: Exchange, mockResponse: any) {
    exchange.fetch = async (url, method = 'GET', headers: any = undefined, body: any = undefined) => mockResponse;
    return exchange;
}

export function setFetchResponseByUrl (exchange: Exchange, responsesByUrl: any) {
    const fragments = Object.keys (responsesByUrl);
    exchange.fetch = async (url, method = 'GET', headers: any = undefined, body: any = undefined) => {
        const matched = fragments.find ((fragment) => url.indexOf (fragment) >= 0);
        return responsesByUrl[matched !== undefined ? matched : fragments[0]];
    };
    return exchange;
}

export function setupWsMockTransport (exchange: any, url: string) {
    const client = exchange.client (url);
    client.startedConnecting = true;
    client.isConnected = true;
    client.connectionEstablished = exchange.milliseconds ();
    client.mockSentMessages = [];
    client.connection = {
        'readyState': 1,
        'send': (message: any, options: any = undefined, callback: any = undefined) => {
            let parsed = message;
            try {
                parsed = JSON.parse (message);
            } catch (e) {
                parsed = message;
            }
            client.mockSentMessages.push (parsed);
            if (callback !== undefined) {
                callback ();
            }
        },
        'close': () => {},
    };
    client.connected.resolve (url);
    return exchange;
}

export const getWsSentMessages = (exchange: any, url: string) => exchange.client (url).mockSentMessages;
export const injectWsMessage = (exchange: any, url: string, message: any) => { exchange.routeMessage (exchange.client (url), message); };
export const wsClientHasPendingFutures = (exchange: any, url: string) => Object.keys (exchange.client (url).futures).length > 0;
export const markWsTestCompleted = (exchange: any, url: string) => { exchange.client (url).wsTestCompleted = true; };
export const isWsTestCompleted = (exchange: any, url: string) => exchange.client (url).wsTestCompleted === true;

export function rejectPendingWsFutures (exchange: any, url: string) {
    const client = exchange.client (url);
    for (const hash of Object.keys (client.futures)) {
        client.reject (new ExchangeError ('static ws test: the injected messages did not resolve the watch future'), hash);
    }
}

export const isNullValue = (value: any) => value === null;
export const close = async (exchange: Exchange) => { await exchange.close (); };
export const isSync = () => false;
export const getRootDir = () => ROOT_DIR;
export const getEnvVars = () => ENV_VARS;
export const getLang = () => LANG;
export const getExt = () => EXT;
export const isWindows = () => process.platform === 'win32';
export const isLinux = () => process.platform === 'linux';
export const isAmd64 = () => process.arch === 'x64';

export default {};
