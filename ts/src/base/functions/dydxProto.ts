import { base64 } from '@scure/base';
import type { Dict } from '../types.js';

// Compact zero-dependency protobuf wire encoder for dYdX v4 Cosmos transactions.
// Field order, wire types, and empty-packed tags match @osmonauts/telescope output.
const utf8 = new TextEncoder ();

export const DYDX_SIGN_MODE_UNSPECIFIED = 0;
export const DYDX_SIGN_MODE_DIRECT = 1;

function decodeBytes (value: any): Uint8Array {
    if (value === undefined || value === null) {
        return new Uint8Array (0);
    }
    if (typeof value === 'string') {
        if (value.length === 0) {
            return new Uint8Array (0);
        }
        const rem = value.length % 4;
        const padded = (rem === 0) ? value : value + '='.repeat (4 - rem);
        return base64.decode (padded);
    }
    if (value instanceof Uint8Array) {
        return value;
    }
    return new Uint8Array (value);
}

export function toDydxUint64 (value: any): bigint {
    if (value === undefined || value === null) {
        return 0n;
    }
    if (typeof value === 'bigint') {
        return BigInt.asUintN (64, value);
    }
    if (typeof value === 'number') {
        return Number.isFinite (value) ? BigInt.asUintN (64, BigInt (Math.trunc (value))) : 0n;
    }
    if (typeof value === 'string') {
        const trimmed = value.trim ();
        return (trimmed === '') ? 0n : BigInt.asUintN (64, BigInt (trimmed));
    }
    if (typeof value === 'object') {
        if (typeof value['low'] === 'number' && typeof value['high'] === 'number') {
            return (BigInt (value['high'] >>> 0) << 32n) | BigInt (value['low'] >>> 0);
        }
        const str = String (value).trim ();
        return (str === '') ? 0n : BigInt.asUintN (64, BigInt (str));
    }
    return 0n;
}

class PbWriter {
    buf: number[] = [];

    uint32 (value: any): this {
        let n = value >>> 0;
        while (n > 127) {
            this.buf.push ((n & 127) | 128);
            n >>>= 7;
        }
        this.buf.push (n);
        return this;
    }

    int32 (value: any): this {
        const n = value | 0;
        if (n < 0) {
            return this.uint64 (BigInt.asUintN (64, BigInt (n)));
        }
        return this.uint32 (n);
    }

    uint64 (value: bigint): this {
        let n = BigInt.asUintN (64, value);
        while (n > 127n) {
            this.buf.push (Number (n & 127n) | 128);
            n >>= 7n;
        }
        this.buf.push (Number (n));
        return this;
    }

    fixed32 (value: any): this {
        const n = value >>> 0;
        this.buf.push (n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255);
        return this;
    }

    bool (value: boolean): this {
        this.buf.push (value ? 1 : 0);
        return this;
    }

    string (value: string): this {
        const encoded = utf8.encode (value);
        this.uint32 (encoded.length);
        for (let i = 0; i < encoded.length; i++) {
            this.buf.push (encoded[i]);
        }
        return this;
    }

    bytes (value: any): this {
        const raw = decodeBytes (value);
        this.uint32 (raw.length);
        for (let i = 0; i < raw.length; i++) {
            this.buf.push (raw[i]);
        }
        return this;
    }

    sub (tag: number, fn: (w: PbWriter) => void): this {
        const child = new PbWriter ();
        fn (child);
        this.uint32 (tag);
        this.uint32 (child.buf.length);
        for (let i = 0; i < child.buf.length; i++) {
            this.buf.push (child.buf[i]);
        }
        return this;
    }

    finish (): Uint8Array {
        return new Uint8Array (this.buf);
    }
}

function hasBytes (value: any): boolean {
    return value !== undefined && value !== null && value.length !== 0;
}

function nonZeroScalar (value: any): boolean {
    return value !== undefined && value !== null && value !== 0;
}

function writeAny (msg: Dict, w: PbWriter): void {
    const typeUrl = msg['typeUrl'] ?? '';
    if (typeUrl !== '') {
        w.uint32 (10).string (typeUrl);
    }
    if (hasBytes (msg['value'])) {
        w.uint32 (18).bytes (msg['value']);
    }
}

function writePubKey (msg: Dict, w: PbWriter): void {
    if (hasBytes (msg['key'])) {
        w.uint32 (10).bytes (msg['key']);
    }
}

function writeTxExtension (msg: Dict, w: PbWriter): void {
    const list: any[] = msg['selectedAuthenticators'] ?? [];
    w.sub (10, (sub) => {
        for (let i = 0; i < list.length; i++) {
            sub.uint64 (toDydxUint64 (list[i]));
        }
    });
}

function writeSubaccountId (msg: Dict, w: PbWriter): void {
    const owner = msg['owner'] ?? '';
    if (owner !== '') {
        w.uint32 (10).string (owner);
    }
    if (nonZeroScalar (msg['number'])) {
        w.uint32 (16).uint32 (msg['number']);
    }
}

function writeOrderId (msg: Dict, w: PbWriter): void {
    if (msg['subaccountId'] !== undefined && msg['subaccountId'] !== null) {
        w.sub (10, (sub) => writeSubaccountId (msg['subaccountId'], sub));
    }
    if (nonZeroScalar (msg['clientId'])) {
        w.uint32 (21).fixed32 (msg['clientId']);
    }
    if (nonZeroScalar (msg['orderFlags'])) {
        w.uint32 (24).uint32 (msg['orderFlags']);
    }
    if (nonZeroScalar (msg['clobPairId'])) {
        w.uint32 (32).uint32 (msg['clobPairId']);
    }
}

function writeTwapParameters (msg: Dict, w: PbWriter): void {
    if (nonZeroScalar (msg['duration'])) {
        w.uint32 (8).uint32 (msg['duration']);
    }
    if (nonZeroScalar (msg['interval'])) {
        w.uint32 (16).uint32 (msg['interval']);
    }
    if (nonZeroScalar (msg['priceTolerance'])) {
        w.uint32 (24).uint32 (msg['priceTolerance']);
    }
}

function writeBuilderCodeParameters (msg: Dict, w: PbWriter): void {
    const builderAddress = msg['builderAddress'] ?? '';
    if (builderAddress !== '') {
        w.uint32 (10).string (builderAddress);
    }
    if (nonZeroScalar (msg['feePpm'])) {
        w.uint32 (16).uint32 (msg['feePpm']);
    }
}

function writeOrder (msg: Dict, w: PbWriter): void {
    if (msg['orderId'] !== undefined && msg['orderId'] !== null) {
        w.sub (10, (sub) => writeOrderId (msg['orderId'], sub));
    }
    if (nonZeroScalar (msg['side'])) {
        w.uint32 (16).int32 (msg['side']);
    }
    const quantums = toDydxUint64 (msg['quantums']);
    if (quantums !== 0n) {
        w.uint32 (24).uint64 (quantums);
    }
    const subticks = toDydxUint64 (msg['subticks']);
    if (subticks !== 0n) {
        w.uint32 (32).uint64 (subticks);
    }
    if (msg['goodTilBlock'] !== undefined && msg['goodTilBlock'] !== null) {
        w.uint32 (40).uint32 (msg['goodTilBlock']);
    }
    if (msg['goodTilBlockTime'] !== undefined && msg['goodTilBlockTime'] !== null) {
        w.uint32 (53).fixed32 (msg['goodTilBlockTime']);
    }
    if (nonZeroScalar (msg['timeInForce'])) {
        w.uint32 (56).int32 (msg['timeInForce']);
    }
    if (msg['reduceOnly'] === true) {
        w.uint32 (64).bool (true);
    }
    if (nonZeroScalar (msg['clientMetadata'])) {
        w.uint32 (72).uint32 (msg['clientMetadata']);
    }
    if (nonZeroScalar (msg['conditionType'])) {
        w.uint32 (80).int32 (msg['conditionType']);
    }
    const triggerSubticks = toDydxUint64 (msg['conditionalOrderTriggerSubticks']);
    if (triggerSubticks !== 0n) {
        w.uint32 (88).uint64 (triggerSubticks);
    }
    if (msg['twapParameters'] !== undefined && msg['twapParameters'] !== null) {
        w.sub (98, (sub) => writeTwapParameters (msg['twapParameters'], sub));
    }
    if (msg['builderCodeParameters'] !== undefined && msg['builderCodeParameters'] !== null) {
        w.sub (106, (sub) => writeBuilderCodeParameters (msg['builderCodeParameters'], sub));
    }
    const routerAddress = msg['orderRouterAddress'] ?? '';
    if (routerAddress !== '') {
        w.uint32 (114).string (routerAddress);
    }
}

function writeMsgPlaceOrder (msg: Dict, w: PbWriter): void {
    if (msg['order'] !== undefined && msg['order'] !== null) {
        w.sub (10, (sub) => writeOrder (msg['order'], sub));
    }
}

function writeMsgCancelOrder (msg: Dict, w: PbWriter): void {
    if (msg['orderId'] !== undefined && msg['orderId'] !== null) {
        w.sub (10, (sub) => writeOrderId (msg['orderId'], sub));
    }
    if (msg['goodTilBlock'] !== undefined && msg['goodTilBlock'] !== null) {
        w.uint32 (16).uint32 (msg['goodTilBlock']);
    }
    if (msg['goodTilBlockTime'] !== undefined && msg['goodTilBlockTime'] !== null) {
        w.uint32 (29).fixed32 (msg['goodTilBlockTime']);
    }
}

function writeOrderBatch (msg: Dict, w: PbWriter): void {
    if (nonZeroScalar (msg['clobPairId'])) {
        w.uint32 (8).uint32 (msg['clobPairId']);
    }
    const ids: any[] = msg['clientIds'] ?? [];
    w.sub (18, (sub) => {
        for (let i = 0; i < ids.length; i++) {
            sub.uint32 (ids[i]);
        }
    });
}

function writeMsgBatchCancel (msg: Dict, w: PbWriter): void {
    if (msg['subaccountId'] !== undefined && msg['subaccountId'] !== null) {
        w.sub (10, (sub) => writeSubaccountId (msg['subaccountId'], sub));
    }
    const cancels: Dict[] = msg['shortTermCancels'] ?? [];
    for (let i = 0; i < cancels.length; i++) {
        w.sub (18, (sub) => writeOrderBatch (cancels[i], sub));
    }
    if (nonZeroScalar (msg['goodTilBlock'])) {
        w.uint32 (24).uint32 (msg['goodTilBlock']);
    }
}

function writeTransfer (msg: Dict, w: PbWriter): void {
    if (msg['sender'] !== undefined && msg['sender'] !== null) {
        w.sub (10, (sub) => writeSubaccountId (msg['sender'], sub));
    }
    if (msg['recipient'] !== undefined && msg['recipient'] !== null) {
        w.sub (18, (sub) => writeSubaccountId (msg['recipient'], sub));
    }
    if (nonZeroScalar (msg['assetId'])) {
        w.uint32 (24).uint32 (msg['assetId']);
    }
    const amount = toDydxUint64 (msg['amount']);
    if (amount !== 0n) {
        w.uint32 (32).uint64 (amount);
    }
}

function writeMsgCreateTransfer (msg: Dict, w: PbWriter): void {
    if (msg['transfer'] !== undefined && msg['transfer'] !== null) {
        w.sub (10, (sub) => writeTransfer (msg['transfer'], sub));
    }
}

function writeMsgDepositToSubaccount (msg: Dict, w: PbWriter): void {
    const sender = msg['sender'] ?? '';
    if (sender !== '') {
        w.uint32 (10).string (sender);
    }
    if (msg['recipient'] !== undefined && msg['recipient'] !== null) {
        w.sub (18, (sub) => writeSubaccountId (msg['recipient'], sub));
    }
    if (nonZeroScalar (msg['assetId'])) {
        w.uint32 (24).uint32 (msg['assetId']);
    }
    const quantums = toDydxUint64 (msg['quantums']);
    if (quantums !== 0n) {
        w.uint32 (32).uint64 (quantums);
    }
}

function writeMsgWithdrawFromSubaccount (msg: Dict, w: PbWriter): void {
    // Matches telescope field order: sender (field 2) before recipient (field 1).
    if (msg['sender'] !== undefined && msg['sender'] !== null) {
        w.sub (18, (sub) => writeSubaccountId (msg['sender'], sub));
    }
    const recipient = msg['recipient'] ?? '';
    if (recipient !== '') {
        w.uint32 (10).string (recipient);
    }
    if (nonZeroScalar (msg['assetId'])) {
        w.uint32 (24).uint32 (msg['assetId']);
    }
    const quantums = toDydxUint64 (msg['quantums']);
    if (quantums !== 0n) {
        w.uint32 (32).uint64 (quantums);
    }
}

const REGISTRY: Record<string, (msg: Dict, w: PbWriter) => void> = {
    '/dydxprotocol.clob.MsgPlaceOrder': writeMsgPlaceOrder,
    '/dydxprotocol.clob.MsgCancelOrder': writeMsgCancelOrder,
    '/dydxprotocol.clob.MsgBatchCancel': writeMsgBatchCancel,
    '/dydxprotocol.sending.MsgCreateTransfer': writeMsgCreateTransfer,
    '/dydxprotocol.sending.MsgWithdrawFromSubaccount': writeMsgWithdrawFromSubaccount,
    '/dydxprotocol.sending.MsgDepositToSubaccount': writeMsgDepositToSubaccount,
    '/dydxprotocol.accountplus.TxExtension': writeTxExtension,
    '/cosmos.crypto.secp256k1.PubKey': writePubKey,
};

export interface DydxAny {
    typeUrl: string;
    value: Uint8Array;
}

export function encodeDydxAny (encodeObject: Dict): DydxAny {
    const typeUrl = encodeObject['typeUrl'];
    const encoder = REGISTRY[typeUrl];
    if (encoder === undefined) {
        throw new Error ('Unsupport type url: ' + typeUrl);
    }
    const w = new PbWriter ();
    encoder (encodeObject['value'] ?? {}, w);
    return {
        'typeUrl': typeUrl,
        'value': w.finish (),
    };
}

function writeCoin (msg: Dict, w: PbWriter): void {
    const denom = msg['denom'] ?? '';
    if (denom !== '') {
        w.uint32 (10).string (denom);
    }
    const amount = msg['amount'] ?? '';
    if (amount !== '') {
        w.uint32 (18).string (amount);
    }
}

function writeFee (msg: Dict, w: PbWriter): void {
    const amount: Dict[] = msg['amount'] ?? [];
    for (let i = 0; i < amount.length; i++) {
        w.sub (10, (sub) => writeCoin (amount[i], sub));
    }
    const gasLimit = toDydxUint64 (msg['gasLimit']);
    if (gasLimit !== 0n) {
        w.uint32 (16).uint64 (gasLimit);
    }
    const payer = msg['payer'] ?? '';
    if (payer !== '') {
        w.uint32 (26).string (payer);
    }
    const granter = msg['granter'] ?? '';
    if (granter !== '') {
        w.uint32 (34).string (granter);
    }
}

function writeTip (msg: Dict, w: PbWriter): void {
    const amount: Dict[] = msg['amount'] ?? [];
    for (let i = 0; i < amount.length; i++) {
        w.sub (10, (sub) => writeCoin (amount[i], sub));
    }
    const tipper = msg['tipper'] ?? '';
    if (tipper !== '') {
        w.uint32 (18).string (tipper);
    }
}

function writeCompactBitArray (msg: Dict, w: PbWriter): void {
    if (nonZeroScalar (msg['extraBitsStored'])) {
        w.uint32 (8).uint32 (msg['extraBitsStored']);
    }
    if (hasBytes (msg['elems'])) {
        w.uint32 (18).bytes (msg['elems']);
    }
}

function writeModeInfo (msg: Dict, w: PbWriter): void {
    if (msg['single'] !== undefined && msg['single'] !== null) {
        w.sub (10, (sub) => {
            if (nonZeroScalar (msg['single']['mode'])) {
                sub.uint32 (8).int32 (msg['single']['mode']);
            }
        });
    }
    if (msg['multi'] !== undefined && msg['multi'] !== null) {
        w.sub (18, (sub) => {
            if (msg['multi']['bitarray'] !== undefined && msg['multi']['bitarray'] !== null) {
                sub.sub (10, (ba) => writeCompactBitArray (msg['multi']['bitarray'], ba));
            }
            const modeInfos: Dict[] = msg['multi']['modeInfos'] ?? [];
            for (let i = 0; i < modeInfos.length; i++) {
                sub.sub (18, (mi) => writeModeInfo (modeInfos[i], mi));
            }
        });
    }
}

function writeSignerInfo (msg: Dict, w: PbWriter): void {
    if (msg['publicKey'] !== undefined && msg['publicKey'] !== null) {
        w.sub (10, (sub) => writeAny (msg['publicKey'], sub));
    }
    if (msg['modeInfo'] !== undefined && msg['modeInfo'] !== null) {
        w.sub (18, (sub) => writeModeInfo (msg['modeInfo'], sub));
    }
    const sequence = toDydxUint64 (msg['sequence']);
    if (sequence !== 0n) {
        w.uint32 (24).uint64 (sequence);
    }
}

function writeTxBody (msg: Dict, w: PbWriter): void {
    const messages: Dict[] = msg['messages'] ?? [];
    for (let i = 0; i < messages.length; i++) {
        w.sub (10, (sub) => writeAny (messages[i], sub));
    }
    const memo = msg['memo'] ?? '';
    if (memo !== '') {
        w.uint32 (18).string (memo);
    }
    const timeoutHeight = toDydxUint64 (msg['timeoutHeight']);
    if (timeoutHeight !== 0n) {
        w.uint32 (24).uint64 (timeoutHeight);
    }
    const extensionOptions: Dict[] = msg['extensionOptions'] ?? [];
    for (let i = 0; i < extensionOptions.length; i++) {
        w.sub (8186, (sub) => writeAny (extensionOptions[i], sub));
    }
    const nonCriticalExtensionOptions: Dict[] = msg['nonCriticalExtensionOptions'] ?? [];
    for (let i = 0; i < nonCriticalExtensionOptions.length; i++) {
        w.sub (16378, (sub) => writeAny (nonCriticalExtensionOptions[i], sub));
    }
}

function writeAuthInfo (msg: Dict, w: PbWriter): void {
    const signerInfos: Dict[] = msg['signerInfos'] ?? [];
    for (let i = 0; i < signerInfos.length; i++) {
        w.sub (10, (sub) => writeSignerInfo (signerInfos[i], sub));
    }
    if (msg['fee'] !== undefined && msg['fee'] !== null) {
        w.sub (18, (sub) => writeFee (msg['fee'], sub));
    }
    if (msg['tip'] !== undefined && msg['tip'] !== null) {
        w.sub (26, (sub) => writeTip (msg['tip'], sub));
    }
}

export function encodeDydxTxBody (msg: Dict): Uint8Array {
    const w = new PbWriter ();
    writeTxBody (msg, w);
    return w.finish ();
}

export function encodeDydxAuthInfo (msg: Dict): Uint8Array {
    const w = new PbWriter ();
    writeAuthInfo (msg, w);
    return w.finish ();
}

export function encodeDydxTx (msg: Dict): Uint8Array {
    const w = new PbWriter ();
    if (msg['body'] !== undefined && msg['body'] !== null) {
        w.sub (10, (sub) => writeTxBody (msg['body'], sub));
    }
    if (msg['authInfo'] !== undefined && msg['authInfo'] !== null) {
        w.sub (18, (sub) => writeAuthInfo (msg['authInfo'], sub));
    }
    const signatures: any[] = msg['signatures'] ?? [];
    for (let i = 0; i < signatures.length; i++) {
        w.uint32 (26).bytes (signatures[i]);
    }
    return w.finish ();
}

export function encodeDydxSignDoc (msg: Dict): Uint8Array {
    const w = new PbWriter ();
    if (hasBytes (msg['bodyBytes'])) {
        w.uint32 (10).bytes (msg['bodyBytes']);
    }
    if (hasBytes (msg['authInfoBytes'])) {
        w.uint32 (18).bytes (msg['authInfoBytes']);
    }
    const chainId = msg['chainId'] ?? '';
    if (chainId !== '') {
        w.uint32 (26).string (chainId);
    }
    const accountNumber = toDydxUint64 (msg['accountNumber']);
    if (accountNumber !== 0n) {
        w.uint32 (32).uint64 (accountNumber);
    }
    return w.finish ();
}

export function encodeDydxTxRaw (msg: Dict): Uint8Array {
    const w = new PbWriter ();
    if (hasBytes (msg['bodyBytes'])) {
        w.uint32 (10).bytes (msg['bodyBytes']);
    }
    if (hasBytes (msg['authInfoBytes'])) {
        w.uint32 (18).bytes (msg['authInfoBytes']);
    }
    const signatures: any[] = msg['signatures'] ?? [];
    for (let i = 0; i < signatures.length; i++) {
        w.uint32 (26).bytes (signatures[i]);
    }
    return w.finish ();
}
