'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var Exchange = require('../Exchange.js');
var mexcProto = require('../functions/mexcProto.js');

// ----------------------------------------------------------------------------
// ----------------------------------------------------------------------------
class MexcExchange extends Exchange["default"] {
    decodeProtoMsg(data) {
        if (data instanceof ArrayBuffer) {
            return mexcProto.decodeMexcProto(new Uint8Array(data));
        }
        if (data instanceof Uint8Array) {
            return mexcProto.decodeMexcProto(data);
        }
        return data;
    }
}

exports.MexcExchange = MexcExchange;
