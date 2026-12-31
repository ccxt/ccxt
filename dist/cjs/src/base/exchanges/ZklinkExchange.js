'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var sha2_js = require('@noble/hashes/sha2.js');
var Exchange = require('../Exchange.js');
var Precise = require('../Precise.js');
var zklinkSdkWeb = require('../../static_dependencies/zklink/zklink-sdk-web.js');

// ----------------------------------------------------------------------------
// ----------------------------------------------------------------------------
class ZklinkExchange extends Exchange["default"] {
    async getZKContractSignatureObj(seed, params = {}) {
        const formattedSlotId = BigInt('0x' + this.remove0xPrefix(this.hash(this.encode(this.safeString(params, 'slotId', '')), sha2_js.sha256, 'hex'))).toString();
        const formattedNonce = BigInt('0x' + this.remove0xPrefix(this.hash(this.encode(this.safeString(params, 'nonce', '')), sha2_js.sha256, 'hex'))).toString();
        const formattedUint64 = '18446744073709551615';
        const formattedUint32 = '4294967295';
        let accountIdString = Precise["default"].stringMod(this.safeString(params, 'accountId', '0'), formattedUint32);
        if (accountIdString === undefined) {
            accountIdString = '0';
        }
        let slotIdString = Precise["default"].stringDiv(Precise["default"].stringMod(formattedSlotId, formattedUint64), formattedUint32);
        if (slotIdString === undefined) {
            slotIdString = '0';
        }
        let nonceString = Precise["default"].stringMod(formattedNonce, formattedUint32);
        if (nonceString === undefined) {
            nonceString = '0';
        }
        const accountId = parseInt(accountIdString, 10);
        const slotId = parseInt(slotIdString, 10);
        const nonce = parseInt(nonceString, 10);
        await zklinkSdkWeb["default"]();
        const _signer = zklinkSdkWeb.newRpcSignerWithProvider({});
        await _signer.initZklinkSigner(seed);
        const pairId = this.safeInteger(params, 'pairId', 0);
        let sizeString = Precise["default"].stringMul(this.safeString(params, 'size', '0'), '1e18');
        if (sizeString === undefined) {
            sizeString = '0';
        }
        let priceString = Precise["default"].stringMul(this.safeString(params, 'price', '0'), '1e18');
        if (priceString === undefined) {
            priceString = '0';
        }
        let makerFeeRateString = Precise["default"].stringMul(this.safeString(params, 'makerFeeRate', '0'), '10000');
        if (makerFeeRateString === undefined) {
            makerFeeRateString = '0';
        }
        let takerFeeRateString = Precise["default"].stringMul(this.safeString(params, 'takerFeeRate', '0'), '10000');
        if (takerFeeRateString === undefined) {
            takerFeeRateString = '0';
        }
        const tx_builder = new zklinkSdkWeb.ContractBuilder(accountId, 0, slotId, nonce, pairId, sizeString, priceString, this.safeString(params, 'direction') === 'BUY', parseInt(makerFeeRateString), parseInt(takerFeeRateString), false);
        const contractor = zklinkSdkWeb.newContract(tx_builder);
        contractor?.sign(_signer?.getZkLinkSigner());
        const tx = contractor.jsValue();
        const zkSign = tx?.signature?.signature;
        return zkSign;
    }
    async getZKTransferSignatureObj(seed, params = {}) {
        await zklinkSdkWeb["default"]();
        const _signer = zklinkSdkWeb.newRpcSignerWithProvider({});
        await _signer.initZklinkSigner(seed);
        let nonce = this.safeString(params, 'nonce', '0');
        if (this.safeBool(params, 'isContract', false)) {
            const formattedUint32 = '4294967295';
            const formattedNonce = BigInt('0x' + this.remove0xPrefix(this.hash(this.encode(nonce), sha2_js.sha256, 'hex'))).toString();
            nonce = Precise["default"].stringMod(formattedNonce, formattedUint32);
        }
        const zkAccountId = this.safeNumber(params, 'zkAccountId', 0);
        const subAccountId = this.safeNumber(params, 'subAccountId', 0);
        const receiverSubAccountId = this.safeNumber(params, 'receiverSubAccountId', 0);
        const tokenId = this.safeNumber(params, 'tokenId', 0);
        const timestampSeconds = this.safeNumber(params, 'timestampSeconds', 0);
        const tx_builder = new zklinkSdkWeb.TransferBuilder((zkAccountId === undefined) ? 0 : zkAccountId, this.safeString(params, 'receiverAddress', ''), (subAccountId === undefined) ? 0 : subAccountId, (receiverSubAccountId === undefined) ? 0 : receiverSubAccountId, (tokenId === undefined) ? 0 : tokenId, this.safeString(params, 'fee', '0'), this.safeString(params, 'amount', '0'), this.parseToInt(nonce), (timestampSeconds === undefined) ? 0 : timestampSeconds);
        const contractor = zklinkSdkWeb.newTransfer(tx_builder);
        contractor?.sign(_signer?.getZkLinkSigner());
        const tx = contractor.jsValue();
        const zkSign = tx?.signature?.signature;
        return zkSign;
    }
}

exports.ZklinkExchange = ZklinkExchange;
