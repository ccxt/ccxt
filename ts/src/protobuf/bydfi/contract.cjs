/*eslint-disable block-scoped-var, id-length, no-control-regex, no-magic-numbers, no-prototype-builtins, no-redeclare, no-shadow, no-var, sort-vars*/
"use strict";

var $protobuf = require("protobufjs/minimal");

var $Reader = $protobuf.Reader, $util = $protobuf.util;

var $root = $protobuf.roots.bydfiContract || ($protobuf.roots.bydfiContract = {});

$root.bydfi = (function() {

    var bydfi = {};

    bydfi.contract = (function() {

        var contract = {};

        contract.AllTickOrderBook = (function() {

            function AllTickOrderBook(properties) {
                this.asks = [];
                this.bids = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            AllTickOrderBook.prototype.s = "";
            AllTickOrderBook.prototype.q = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            AllTickOrderBook.prototype.t = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            AllTickOrderBook.prototype.asks = $util.emptyArray;
            AllTickOrderBook.prototype.bids = $util.emptyArray;

            AllTickOrderBook.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.AllTickOrderBook();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.s = reader.string();
                            break;
                        }
                    case 2: {
                            message.q = reader.int64();
                            break;
                        }
                    case 3: {
                            message.t = reader.int64();
                            break;
                        }
                    case 4: {
                            if (!(message.asks && message.asks.length))
                                message.asks = [];
                            message.asks.push($root.bydfi.contract.ExternalDepth.decode(reader, reader.uint32()));
                            break;
                        }
                    case 5: {
                            if (!(message.bids && message.bids.length))
                                message.bids = [];
                            message.bids.push($root.bydfi.contract.ExternalDepth.decode(reader, reader.uint32()));
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            AllTickOrderBook.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.AllTickOrderBook)
                    return object;
                var message = new $root.bydfi.contract.AllTickOrderBook();
                if (object.s != null)
                    message.s = String(object.s);
                if (object.q != null)
                    if ($util.Long)
                        (message.q = $util.Long.fromValue(object.q)).unsigned = false;
                    else if (typeof object.q === "string")
                        message.q = parseInt(object.q, 10);
                    else if (typeof object.q === "number")
                        message.q = object.q;
                    else if (typeof object.q === "object")
                        message.q = new $util.LongBits(object.q.low >>> 0, object.q.high >>> 0).toNumber();
                if (object.t != null)
                    if ($util.Long)
                        (message.t = $util.Long.fromValue(object.t)).unsigned = false;
                    else if (typeof object.t === "string")
                        message.t = parseInt(object.t, 10);
                    else if (typeof object.t === "number")
                        message.t = object.t;
                    else if (typeof object.t === "object")
                        message.t = new $util.LongBits(object.t.low >>> 0, object.t.high >>> 0).toNumber();
                if (object.asks) {
                    if (!Array.isArray(object.asks))
                        throw TypeError(".bydfi.contract.AllTickOrderBook.asks: array expected");
                    message.asks = [];
                    for (var i = 0; i < object.asks.length; ++i) {
                        if (typeof object.asks[i] !== "object")
                            throw TypeError(".bydfi.contract.AllTickOrderBook.asks: object expected");
                        message.asks[i] = $root.bydfi.contract.ExternalDepth.fromObject(object.asks[i]);
                    }
                }
                if (object.bids) {
                    if (!Array.isArray(object.bids))
                        throw TypeError(".bydfi.contract.AllTickOrderBook.bids: array expected");
                    message.bids = [];
                    for (var i = 0; i < object.bids.length; ++i) {
                        if (typeof object.bids[i] !== "object")
                            throw TypeError(".bydfi.contract.AllTickOrderBook.bids: object expected");
                        message.bids[i] = $root.bydfi.contract.ExternalDepth.fromObject(object.bids[i]);
                    }
                }
                return message;
            };

            AllTickOrderBook.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults) {
                    object.asks = [];
                    object.bids = [];
                }
                if (options.defaults) {
                    object.s = "";
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.q = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.q = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.t = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.t = options.longs === String ? "0" : 0;
                }
                if (message.s != null && message.hasOwnProperty("s"))
                    object.s = message.s;
                if (message.q != null && message.hasOwnProperty("q"))
                    if (typeof message.q === "number")
                        object.q = options.longs === String ? String(message.q) : message.q;
                    else
                        object.q = options.longs === String ? $util.Long.prototype.toString.call(message.q) : options.longs === Number ? new $util.LongBits(message.q.low >>> 0, message.q.high >>> 0).toNumber() : message.q;
                if (message.t != null && message.hasOwnProperty("t"))
                    if (typeof message.t === "number")
                        object.t = options.longs === String ? String(message.t) : message.t;
                    else
                        object.t = options.longs === String ? $util.Long.prototype.toString.call(message.t) : options.longs === Number ? new $util.LongBits(message.t.low >>> 0, message.t.high >>> 0).toNumber() : message.t;
                if (message.asks && message.asks.length) {
                    object.asks = [];
                    for (var j = 0; j < message.asks.length; ++j)
                        object.asks[j] = $root.bydfi.contract.ExternalDepth.toObject(message.asks[j], options);
                }
                if (message.bids && message.bids.length) {
                    object.bids = [];
                    for (var j = 0; j < message.bids.length; ++j)
                        object.bids[j] = $root.bydfi.contract.ExternalDepth.toObject(message.bids[j], options);
                }
                return object;
            };

            AllTickOrderBook.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return AllTickOrderBook;
        })();

        contract.AssetChange = (function() {

            function AssetChange(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            AssetChange.prototype.currency = null;
            AssetChange.prototype.availableBalance = null;
            AssetChange.prototype.frozenBalance = null;
            AssetChange.prototype.positionMargin = null;
            AssetChange.prototype.bonus = null;

            var $oneOfFields;

            Object.defineProperty(AssetChange.prototype, "_currency", {
                get: $util.oneOfGetter($oneOfFields = ["currency"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(AssetChange.prototype, "_availableBalance", {
                get: $util.oneOfGetter($oneOfFields = ["availableBalance"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(AssetChange.prototype, "_frozenBalance", {
                get: $util.oneOfGetter($oneOfFields = ["frozenBalance"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(AssetChange.prototype, "_positionMargin", {
                get: $util.oneOfGetter($oneOfFields = ["positionMargin"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(AssetChange.prototype, "_bonus", {
                get: $util.oneOfGetter($oneOfFields = ["bonus"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            AssetChange.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.AssetChange();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.currency = reader.string();
                            break;
                        }
                    case 2: {
                            message.availableBalance = reader.string();
                            break;
                        }
                    case 3: {
                            message.frozenBalance = reader.string();
                            break;
                        }
                    case 4: {
                            message.positionMargin = reader.string();
                            break;
                        }
                    case 5: {
                            message.bonus = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            AssetChange.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.AssetChange)
                    return object;
                var message = new $root.bydfi.contract.AssetChange();
                if (object.currency != null)
                    message.currency = String(object.currency);
                if (object.availableBalance != null)
                    message.availableBalance = String(object.availableBalance);
                if (object.frozenBalance != null)
                    message.frozenBalance = String(object.frozenBalance);
                if (object.positionMargin != null)
                    message.positionMargin = String(object.positionMargin);
                if (object.bonus != null)
                    message.bonus = String(object.bonus);
                return message;
            };

            AssetChange.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (message.currency != null && message.hasOwnProperty("currency")) {
                    object.currency = message.currency;
                    if (options.oneofs)
                        object._currency = "currency";
                }
                if (message.availableBalance != null && message.hasOwnProperty("availableBalance")) {
                    object.availableBalance = message.availableBalance;
                    if (options.oneofs)
                        object._availableBalance = "availableBalance";
                }
                if (message.frozenBalance != null && message.hasOwnProperty("frozenBalance")) {
                    object.frozenBalance = message.frozenBalance;
                    if (options.oneofs)
                        object._frozenBalance = "frozenBalance";
                }
                if (message.positionMargin != null && message.hasOwnProperty("positionMargin")) {
                    object.positionMargin = message.positionMargin;
                    if (options.oneofs)
                        object._positionMargin = "positionMargin";
                }
                if (message.bonus != null && message.hasOwnProperty("bonus")) {
                    object.bonus = message.bonus;
                    if (options.oneofs)
                        object._bonus = "bonus";
                }
                return object;
            };

            AssetChange.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return AssetChange;
        })();

        contract.BonusNotify = (function() {

            function BonusNotify(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            BonusNotify.prototype.c = null;
            BonusNotify.prototype.b = null;
            BonusNotify.prototype.be = null;
            BonusNotify.prototype.g = false;
            BonusNotify.prototype.ret = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            BonusNotify.prototype.rea = "";

            var $oneOfFields;

            Object.defineProperty(BonusNotify.prototype, "_c", {
                get: $util.oneOfGetter($oneOfFields = ["c"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(BonusNotify.prototype, "_b", {
                get: $util.oneOfGetter($oneOfFields = ["b"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(BonusNotify.prototype, "_be", {
                get: $util.oneOfGetter($oneOfFields = ["be"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            BonusNotify.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.BonusNotify();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.c = reader.string();
                            break;
                        }
                    case 2: {
                            message.b = reader.string();
                            break;
                        }
                    case 3: {
                            message.be = reader.int64();
                            break;
                        }
                    case 4: {
                            message.g = reader.bool();
                            break;
                        }
                    case 5: {
                            message.ret = reader.int64();
                            break;
                        }
                    case 6: {
                            message.rea = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            BonusNotify.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.BonusNotify)
                    return object;
                var message = new $root.bydfi.contract.BonusNotify();
                if (object.c != null)
                    message.c = String(object.c);
                if (object.b != null)
                    message.b = String(object.b);
                if (object.be != null)
                    if ($util.Long)
                        (message.be = $util.Long.fromValue(object.be)).unsigned = false;
                    else if (typeof object.be === "string")
                        message.be = parseInt(object.be, 10);
                    else if (typeof object.be === "number")
                        message.be = object.be;
                    else if (typeof object.be === "object")
                        message.be = new $util.LongBits(object.be.low >>> 0, object.be.high >>> 0).toNumber();
                if (object.g != null)
                    message.g = Boolean(object.g);
                if (object.ret != null)
                    if ($util.Long)
                        (message.ret = $util.Long.fromValue(object.ret)).unsigned = false;
                    else if (typeof object.ret === "string")
                        message.ret = parseInt(object.ret, 10);
                    else if (typeof object.ret === "number")
                        message.ret = object.ret;
                    else if (typeof object.ret === "object")
                        message.ret = new $util.LongBits(object.ret.low >>> 0, object.ret.high >>> 0).toNumber();
                if (object.rea != null)
                    message.rea = String(object.rea);
                return message;
            };

            BonusNotify.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.g = false;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.ret = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.ret = options.longs === String ? "0" : 0;
                    object.rea = "";
                }
                if (message.c != null && message.hasOwnProperty("c")) {
                    object.c = message.c;
                    if (options.oneofs)
                        object._c = "c";
                }
                if (message.b != null && message.hasOwnProperty("b")) {
                    object.b = message.b;
                    if (options.oneofs)
                        object._b = "b";
                }
                if (message.be != null && message.hasOwnProperty("be")) {
                    if (typeof message.be === "number")
                        object.be = options.longs === String ? String(message.be) : message.be;
                    else
                        object.be = options.longs === String ? $util.Long.prototype.toString.call(message.be) : options.longs === Number ? new $util.LongBits(message.be.low >>> 0, message.be.high >>> 0).toNumber() : message.be;
                    if (options.oneofs)
                        object._be = "be";
                }
                if (message.g != null && message.hasOwnProperty("g"))
                    object.g = message.g;
                if (message.ret != null && message.hasOwnProperty("ret"))
                    if (typeof message.ret === "number")
                        object.ret = options.longs === String ? String(message.ret) : message.ret;
                    else
                        object.ret = options.longs === String ? $util.Long.prototype.toString.call(message.ret) : options.longs === Number ? new $util.LongBits(message.ret.low >>> 0, message.ret.high >>> 0).toNumber() : message.ret;
                if (message.rea != null && message.hasOwnProperty("rea"))
                    object.rea = message.rea;
                return object;
            };

            BonusNotify.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return BonusNotify;
        })();

        contract.ChaseLimitOrderNotify = (function() {

            function ChaseLimitOrderNotify(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            ChaseLimitOrderNotify.prototype.symbol = "";
            ChaseLimitOrderNotify.prototype.side = 0;
            ChaseLimitOrderNotify.prototype.notifyType = null;
            ChaseLimitOrderNotify.prototype.errorCode = null;
            ChaseLimitOrderNotify.prototype.orderId = null;

            var $oneOfFields;

            Object.defineProperty(ChaseLimitOrderNotify.prototype, "_notifyType", {
                get: $util.oneOfGetter($oneOfFields = ["notifyType"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ChaseLimitOrderNotify.prototype, "_errorCode", {
                get: $util.oneOfGetter($oneOfFields = ["errorCode"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ChaseLimitOrderNotify.prototype, "_orderId", {
                get: $util.oneOfGetter($oneOfFields = ["orderId"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            ChaseLimitOrderNotify.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.ChaseLimitOrderNotify();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.side = reader.int32();
                            break;
                        }
                    case 3: {
                            message.notifyType = reader.int32();
                            break;
                        }
                    case 4: {
                            message.errorCode = reader.int32();
                            break;
                        }
                    case 5: {
                            message.orderId = reader.int64();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            ChaseLimitOrderNotify.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.ChaseLimitOrderNotify)
                    return object;
                var message = new $root.bydfi.contract.ChaseLimitOrderNotify();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.side != null)
                    message.side = object.side | 0;
                if (object.notifyType != null)
                    message.notifyType = object.notifyType | 0;
                if (object.errorCode != null)
                    message.errorCode = object.errorCode | 0;
                if (object.orderId != null)
                    if ($util.Long)
                        (message.orderId = $util.Long.fromValue(object.orderId)).unsigned = false;
                    else if (typeof object.orderId === "string")
                        message.orderId = parseInt(object.orderId, 10);
                    else if (typeof object.orderId === "number")
                        message.orderId = object.orderId;
                    else if (typeof object.orderId === "object")
                        message.orderId = new $util.LongBits(object.orderId.low >>> 0, object.orderId.high >>> 0).toNumber();
                return message;
            };

            ChaseLimitOrderNotify.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.side = 0;
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.side != null && message.hasOwnProperty("side"))
                    object.side = message.side;
                if (message.notifyType != null && message.hasOwnProperty("notifyType")) {
                    object.notifyType = message.notifyType;
                    if (options.oneofs)
                        object._notifyType = "notifyType";
                }
                if (message.errorCode != null && message.hasOwnProperty("errorCode")) {
                    object.errorCode = message.errorCode;
                    if (options.oneofs)
                        object._errorCode = "errorCode";
                }
                if (message.orderId != null && message.hasOwnProperty("orderId")) {
                    if (typeof message.orderId === "number")
                        object.orderId = options.longs === String ? String(message.orderId) : message.orderId;
                    else
                        object.orderId = options.longs === String ? $util.Long.prototype.toString.call(message.orderId) : options.longs === Number ? new $util.LongBits(message.orderId.low >>> 0, message.orderId.high >>> 0).toNumber() : message.orderId;
                    if (options.oneofs)
                        object._orderId = "orderId";
                }
                return object;
            };

            ChaseLimitOrderNotify.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return ChaseLimitOrderNotify;
        })();

        contract.CommonConfig = (function() {

            function CommonConfig(properties) {
                this.config = {};
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            CommonConfig.prototype.config = $util.emptyObject;

            CommonConfig.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.CommonConfig(), key, value;
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            if (message.config === $util.emptyObject)
                                message.config = {};
                            var end2 = reader.uint32() + reader.pos;
                            key = "";
                            value = "";
                            while (reader.pos < end2) {
                                var tag2 = reader.uint32();
                                switch (tag2 >>> 3) {
                                case 1:
                                    key = reader.string();
                                    break;
                                case 2:
                                    value = reader.string();
                                    break;
                                default:
                                    reader.skipType(tag2 & 7);
                                    break;
                                }
                            }
                            message.config[key] = value;
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            CommonConfig.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.CommonConfig)
                    return object;
                var message = new $root.bydfi.contract.CommonConfig();
                if (object.config) {
                    if (typeof object.config !== "object")
                        throw TypeError(".bydfi.contract.CommonConfig.config: object expected");
                    message.config = {};
                    for (var keys = Object.keys(object.config), i = 0; i < keys.length; ++i)
                        message.config[keys[i]] = String(object.config[keys[i]]);
                }
                return message;
            };

            CommonConfig.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.objects || options.defaults)
                    object.config = {};
                var keys2;
                if (message.config && (keys2 = Object.keys(message.config)).length) {
                    object.config = {};
                    for (var j = 0; j < keys2.length; ++j)
                        object.config[keys2[j]] = message.config[keys2[j]];
                }
                return object;
            };

            CommonConfig.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return CommonConfig;
        })();

        contract.Contract = (function() {

            function Contract(properties) {
                this.indexOrigin = [];
                this.conceptPlate = [];
                this.maxNumOrders = [];
                this.depthStepList = [];
                this.conceptPlateId = [];
                this.riskLimitCustom = [];
                this.leverageFeeRates = [];
                this.tieredFeeRates = [];
                this.tieredContractIds = [];
                this.tagIdList = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            Contract.prototype.symbol = null;
            Contract.prototype.displayName = null;
            Contract.prototype.displayNameEn = null;
            Contract.prototype.positionOpenType = 0;
            Contract.prototype.baseCoin = null;
            Contract.prototype.quoteCoin = null;
            Contract.prototype.baseCoinName = null;
            Contract.prototype.quoteCoinName = null;
            Contract.prototype.futureType = null;
            Contract.prototype.settleCoin = null;
            Contract.prototype.contractSize = null;
            Contract.prototype.minLeverage = null;
            Contract.prototype.maxLeverage = null;
            Contract.prototype.priceScale = null;
            Contract.prototype.volScale = null;
            Contract.prototype.amountScale = null;
            Contract.prototype.priceUnit = null;
            Contract.prototype.volUnit = null;
            Contract.prototype.minVol = null;
            Contract.prototype.maxVol = null;
            Contract.prototype.limitMaxVol = null;
            Contract.prototype.bidLimitPriceRate = null;
            Contract.prototype.askLimitPriceRate = null;
            Contract.prototype.takerFeeRate = null;
            Contract.prototype.makerFeeRate = null;
            Contract.prototype.maintenanceMarginRate = null;
            Contract.prototype.initialMarginRate = null;
            Contract.prototype.riskBaseVol = null;
            Contract.prototype.riskIncrVol = null;
            Contract.prototype.riskIncrMmr = null;
            Contract.prototype.riskIncrImr = null;
            Contract.prototype.riskLevelLimit = null;
            Contract.prototype.priceCoefficientVariation = null;
            Contract.prototype.indexOrigin = $util.emptyArray;
            Contract.prototype.state = 0;
            Contract.prototype.isNew = null;
            Contract.prototype.isHot = null;
            Contract.prototype.isHidden = null;
            Contract.prototype.conceptPlate = $util.emptyArray;
            Contract.prototype.riskLimitType = null;
            Contract.prototype.triggerProtect = null;
            Contract.prototype.maxNumOrders = $util.emptyArray;
            Contract.prototype.depthStepList = $util.emptyArray;
            Contract.prototype.riskLongShortSwitch = null;
            Contract.prototype.riskBaseVolLong = null;
            Contract.prototype.riskIncrVolLong = null;
            Contract.prototype.riskBaseVolShort = null;
            Contract.prototype.riskIncrVolShort = null;
            Contract.prototype.openingTime = null;
            Contract.prototype.openingCountdownOption = null;
            Contract.prototype.conceptPlateId = $util.emptyArray;
            Contract.prototype.riskLimitMode = 0;
            Contract.prototype.riskLimitCustom = $util.emptyArray;
            Contract.prototype.liquidationFeeRate = "";
            Contract.prototype.feeRateMode = 0;
            Contract.prototype.leverageFeeRates = $util.emptyArray;
            Contract.prototype.tieredFeeRates = $util.emptyArray;
            Contract.prototype.tieredDealAmount = null;
            Contract.prototype.tieredEffectiveDay = null;
            Contract.prototype.tieredExcludeZeroFee = null;
            Contract.prototype.tieredAppointContract = null;
            Contract.prototype.tieredExcludeContractId = null;
            Contract.prototype.tieredContractIds = $util.emptyArray;
            Contract.prototype.tagIdList = $util.emptyArray;

            var $oneOfFields;

            Object.defineProperty(Contract.prototype, "_symbol", {
                get: $util.oneOfGetter($oneOfFields = ["symbol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_displayName", {
                get: $util.oneOfGetter($oneOfFields = ["displayName"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_displayNameEn", {
                get: $util.oneOfGetter($oneOfFields = ["displayNameEn"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_baseCoin", {
                get: $util.oneOfGetter($oneOfFields = ["baseCoin"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_quoteCoin", {
                get: $util.oneOfGetter($oneOfFields = ["quoteCoin"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_baseCoinName", {
                get: $util.oneOfGetter($oneOfFields = ["baseCoinName"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_quoteCoinName", {
                get: $util.oneOfGetter($oneOfFields = ["quoteCoinName"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_futureType", {
                get: $util.oneOfGetter($oneOfFields = ["futureType"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_settleCoin", {
                get: $util.oneOfGetter($oneOfFields = ["settleCoin"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_contractSize", {
                get: $util.oneOfGetter($oneOfFields = ["contractSize"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_minLeverage", {
                get: $util.oneOfGetter($oneOfFields = ["minLeverage"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_maxLeverage", {
                get: $util.oneOfGetter($oneOfFields = ["maxLeverage"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_priceScale", {
                get: $util.oneOfGetter($oneOfFields = ["priceScale"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_volScale", {
                get: $util.oneOfGetter($oneOfFields = ["volScale"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_amountScale", {
                get: $util.oneOfGetter($oneOfFields = ["amountScale"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_priceUnit", {
                get: $util.oneOfGetter($oneOfFields = ["priceUnit"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_volUnit", {
                get: $util.oneOfGetter($oneOfFields = ["volUnit"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_minVol", {
                get: $util.oneOfGetter($oneOfFields = ["minVol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_maxVol", {
                get: $util.oneOfGetter($oneOfFields = ["maxVol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_limitMaxVol", {
                get: $util.oneOfGetter($oneOfFields = ["limitMaxVol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_bidLimitPriceRate", {
                get: $util.oneOfGetter($oneOfFields = ["bidLimitPriceRate"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_askLimitPriceRate", {
                get: $util.oneOfGetter($oneOfFields = ["askLimitPriceRate"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_takerFeeRate", {
                get: $util.oneOfGetter($oneOfFields = ["takerFeeRate"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_makerFeeRate", {
                get: $util.oneOfGetter($oneOfFields = ["makerFeeRate"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_maintenanceMarginRate", {
                get: $util.oneOfGetter($oneOfFields = ["maintenanceMarginRate"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_initialMarginRate", {
                get: $util.oneOfGetter($oneOfFields = ["initialMarginRate"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_riskBaseVol", {
                get: $util.oneOfGetter($oneOfFields = ["riskBaseVol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_riskIncrVol", {
                get: $util.oneOfGetter($oneOfFields = ["riskIncrVol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_riskIncrMmr", {
                get: $util.oneOfGetter($oneOfFields = ["riskIncrMmr"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_riskIncrImr", {
                get: $util.oneOfGetter($oneOfFields = ["riskIncrImr"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_riskLevelLimit", {
                get: $util.oneOfGetter($oneOfFields = ["riskLevelLimit"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_priceCoefficientVariation", {
                get: $util.oneOfGetter($oneOfFields = ["priceCoefficientVariation"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_isNew", {
                get: $util.oneOfGetter($oneOfFields = ["isNew"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_isHot", {
                get: $util.oneOfGetter($oneOfFields = ["isHot"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_isHidden", {
                get: $util.oneOfGetter($oneOfFields = ["isHidden"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_riskLimitType", {
                get: $util.oneOfGetter($oneOfFields = ["riskLimitType"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_triggerProtect", {
                get: $util.oneOfGetter($oneOfFields = ["triggerProtect"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_riskLongShortSwitch", {
                get: $util.oneOfGetter($oneOfFields = ["riskLongShortSwitch"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_riskBaseVolLong", {
                get: $util.oneOfGetter($oneOfFields = ["riskBaseVolLong"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_riskIncrVolLong", {
                get: $util.oneOfGetter($oneOfFields = ["riskIncrVolLong"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_riskBaseVolShort", {
                get: $util.oneOfGetter($oneOfFields = ["riskBaseVolShort"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_riskIncrVolShort", {
                get: $util.oneOfGetter($oneOfFields = ["riskIncrVolShort"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_openingTime", {
                get: $util.oneOfGetter($oneOfFields = ["openingTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_openingCountdownOption", {
                get: $util.oneOfGetter($oneOfFields = ["openingCountdownOption"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_tieredDealAmount", {
                get: $util.oneOfGetter($oneOfFields = ["tieredDealAmount"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_tieredEffectiveDay", {
                get: $util.oneOfGetter($oneOfFields = ["tieredEffectiveDay"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_tieredExcludeZeroFee", {
                get: $util.oneOfGetter($oneOfFields = ["tieredExcludeZeroFee"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_tieredAppointContract", {
                get: $util.oneOfGetter($oneOfFields = ["tieredAppointContract"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Contract.prototype, "_tieredExcludeContractId", {
                get: $util.oneOfGetter($oneOfFields = ["tieredExcludeContractId"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Contract.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.Contract();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.displayName = reader.string();
                            break;
                        }
                    case 3: {
                            message.displayNameEn = reader.string();
                            break;
                        }
                    case 4: {
                            message.positionOpenType = reader.int32();
                            break;
                        }
                    case 5: {
                            message.baseCoin = reader.string();
                            break;
                        }
                    case 6: {
                            message.quoteCoin = reader.string();
                            break;
                        }
                    case 7: {
                            message.baseCoinName = reader.string();
                            break;
                        }
                    case 8: {
                            message.quoteCoinName = reader.string();
                            break;
                        }
                    case 9: {
                            message.futureType = reader.int32();
                            break;
                        }
                    case 10: {
                            message.settleCoin = reader.string();
                            break;
                        }
                    case 11: {
                            message.contractSize = reader.string();
                            break;
                        }
                    case 12: {
                            message.minLeverage = reader.int32();
                            break;
                        }
                    case 13: {
                            message.maxLeverage = reader.int32();
                            break;
                        }
                    case 14: {
                            message.priceScale = reader.int32();
                            break;
                        }
                    case 15: {
                            message.volScale = reader.int32();
                            break;
                        }
                    case 16: {
                            message.amountScale = reader.int32();
                            break;
                        }
                    case 17: {
                            message.priceUnit = reader.string();
                            break;
                        }
                    case 18: {
                            message.volUnit = reader.string();
                            break;
                        }
                    case 19: {
                            message.minVol = reader.string();
                            break;
                        }
                    case 20: {
                            message.maxVol = reader.string();
                            break;
                        }
                    case 21: {
                            message.limitMaxVol = reader.string();
                            break;
                        }
                    case 22: {
                            message.bidLimitPriceRate = reader.string();
                            break;
                        }
                    case 23: {
                            message.askLimitPriceRate = reader.string();
                            break;
                        }
                    case 24: {
                            message.takerFeeRate = reader.string();
                            break;
                        }
                    case 25: {
                            message.makerFeeRate = reader.string();
                            break;
                        }
                    case 26: {
                            message.maintenanceMarginRate = reader.string();
                            break;
                        }
                    case 27: {
                            message.initialMarginRate = reader.string();
                            break;
                        }
                    case 28: {
                            message.riskBaseVol = reader.string();
                            break;
                        }
                    case 29: {
                            message.riskIncrVol = reader.string();
                            break;
                        }
                    case 30: {
                            message.riskIncrMmr = reader.string();
                            break;
                        }
                    case 31: {
                            message.riskIncrImr = reader.string();
                            break;
                        }
                    case 32: {
                            message.riskLevelLimit = reader.int32();
                            break;
                        }
                    case 33: {
                            message.priceCoefficientVariation = reader.string();
                            break;
                        }
                    case 34: {
                            if (!(message.indexOrigin && message.indexOrigin.length))
                                message.indexOrigin = [];
                            message.indexOrigin.push(reader.string());
                            break;
                        }
                    case 35: {
                            message.state = reader.int32();
                            break;
                        }
                    case 36: {
                            message.isNew = reader.bool();
                            break;
                        }
                    case 37: {
                            message.isHot = reader.bool();
                            break;
                        }
                    case 38: {
                            message.isHidden = reader.bool();
                            break;
                        }
                    case 39: {
                            if (!(message.conceptPlate && message.conceptPlate.length))
                                message.conceptPlate = [];
                            message.conceptPlate.push(reader.string());
                            break;
                        }
                    case 40: {
                            message.riskLimitType = reader.int32();
                            break;
                        }
                    case 41: {
                            message.triggerProtect = reader.string();
                            break;
                        }
                    case 42: {
                            if (!(message.maxNumOrders && message.maxNumOrders.length))
                                message.maxNumOrders = [];
                            if ((tag & 7) === 2) {
                                var end2 = reader.uint32() + reader.pos;
                                while (reader.pos < end2)
                                    message.maxNumOrders.push(reader.int32());
                            } else
                                message.maxNumOrders.push(reader.int32());
                            break;
                        }
                    case 43: {
                            if (!(message.depthStepList && message.depthStepList.length))
                                message.depthStepList = [];
                            message.depthStepList.push(reader.string());
                            break;
                        }
                    case 44: {
                            message.riskLongShortSwitch = reader.int32();
                            break;
                        }
                    case 45: {
                            message.riskBaseVolLong = reader.string();
                            break;
                        }
                    case 46: {
                            message.riskIncrVolLong = reader.string();
                            break;
                        }
                    case 47: {
                            message.riskBaseVolShort = reader.string();
                            break;
                        }
                    case 48: {
                            message.riskIncrVolShort = reader.string();
                            break;
                        }
                    case 49: {
                            message.openingTime = reader.int64();
                            break;
                        }
                    case 50: {
                            message.openingCountdownOption = reader.int32();
                            break;
                        }
                    case 51: {
                            if (!(message.conceptPlateId && message.conceptPlateId.length))
                                message.conceptPlateId = [];
                            if ((tag & 7) === 2) {
                                var end2 = reader.uint32() + reader.pos;
                                while (reader.pos < end2)
                                    message.conceptPlateId.push(reader.int32());
                            } else
                                message.conceptPlateId.push(reader.int32());
                            break;
                        }
                    case 52: {
                            message.riskLimitMode = reader.int32();
                            break;
                        }
                    case 53: {
                            if (!(message.riskLimitCustom && message.riskLimitCustom.length))
                                message.riskLimitCustom = [];
                            message.riskLimitCustom.push($root.bydfi.contract.RiskLimit.decode(reader, reader.uint32()));
                            break;
                        }
                    case 54: {
                            message.liquidationFeeRate = reader.string();
                            break;
                        }
                    case 55: {
                            message.feeRateMode = reader.int32();
                            break;
                        }
                    case 56: {
                            if (!(message.leverageFeeRates && message.leverageFeeRates.length))
                                message.leverageFeeRates = [];
                            message.leverageFeeRates.push($root.bydfi.contract.ContractFeeRate.decode(reader, reader.uint32()));
                            break;
                        }
                    case 57: {
                            if (!(message.tieredFeeRates && message.tieredFeeRates.length))
                                message.tieredFeeRates = [];
                            message.tieredFeeRates.push($root.bydfi.contract.ContractFeeRate.decode(reader, reader.uint32()));
                            break;
                        }
                    case 58: {
                            message.tieredDealAmount = reader.string();
                            break;
                        }
                    case 59: {
                            message.tieredEffectiveDay = reader.int32();
                            break;
                        }
                    case 60: {
                            message.tieredExcludeZeroFee = reader.bool();
                            break;
                        }
                    case 61: {
                            message.tieredAppointContract = reader.bool();
                            break;
                        }
                    case 62: {
                            message.tieredExcludeContractId = reader.bool();
                            break;
                        }
                    case 63: {
                            if (!(message.tieredContractIds && message.tieredContractIds.length))
                                message.tieredContractIds = [];
                            if ((tag & 7) === 2) {
                                var end2 = reader.uint32() + reader.pos;
                                while (reader.pos < end2)
                                    message.tieredContractIds.push(reader.int32());
                            } else
                                message.tieredContractIds.push(reader.int32());
                            break;
                        }
                    case 64: {
                            if (!(message.tagIdList && message.tagIdList.length))
                                message.tagIdList = [];
                            if ((tag & 7) === 2) {
                                var end2 = reader.uint32() + reader.pos;
                                while (reader.pos < end2)
                                    message.tagIdList.push(reader.int64());
                            } else
                                message.tagIdList.push(reader.int64());
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            Contract.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.Contract)
                    return object;
                var message = new $root.bydfi.contract.Contract();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.displayName != null)
                    message.displayName = String(object.displayName);
                if (object.displayNameEn != null)
                    message.displayNameEn = String(object.displayNameEn);
                if (object.positionOpenType != null)
                    message.positionOpenType = object.positionOpenType | 0;
                if (object.baseCoin != null)
                    message.baseCoin = String(object.baseCoin);
                if (object.quoteCoin != null)
                    message.quoteCoin = String(object.quoteCoin);
                if (object.baseCoinName != null)
                    message.baseCoinName = String(object.baseCoinName);
                if (object.quoteCoinName != null)
                    message.quoteCoinName = String(object.quoteCoinName);
                if (object.futureType != null)
                    message.futureType = object.futureType | 0;
                if (object.settleCoin != null)
                    message.settleCoin = String(object.settleCoin);
                if (object.contractSize != null)
                    message.contractSize = String(object.contractSize);
                if (object.minLeverage != null)
                    message.minLeverage = object.minLeverage | 0;
                if (object.maxLeverage != null)
                    message.maxLeverage = object.maxLeverage | 0;
                if (object.priceScale != null)
                    message.priceScale = object.priceScale | 0;
                if (object.volScale != null)
                    message.volScale = object.volScale | 0;
                if (object.amountScale != null)
                    message.amountScale = object.amountScale | 0;
                if (object.priceUnit != null)
                    message.priceUnit = String(object.priceUnit);
                if (object.volUnit != null)
                    message.volUnit = String(object.volUnit);
                if (object.minVol != null)
                    message.minVol = String(object.minVol);
                if (object.maxVol != null)
                    message.maxVol = String(object.maxVol);
                if (object.limitMaxVol != null)
                    message.limitMaxVol = String(object.limitMaxVol);
                if (object.bidLimitPriceRate != null)
                    message.bidLimitPriceRate = String(object.bidLimitPriceRate);
                if (object.askLimitPriceRate != null)
                    message.askLimitPriceRate = String(object.askLimitPriceRate);
                if (object.takerFeeRate != null)
                    message.takerFeeRate = String(object.takerFeeRate);
                if (object.makerFeeRate != null)
                    message.makerFeeRate = String(object.makerFeeRate);
                if (object.maintenanceMarginRate != null)
                    message.maintenanceMarginRate = String(object.maintenanceMarginRate);
                if (object.initialMarginRate != null)
                    message.initialMarginRate = String(object.initialMarginRate);
                if (object.riskBaseVol != null)
                    message.riskBaseVol = String(object.riskBaseVol);
                if (object.riskIncrVol != null)
                    message.riskIncrVol = String(object.riskIncrVol);
                if (object.riskIncrMmr != null)
                    message.riskIncrMmr = String(object.riskIncrMmr);
                if (object.riskIncrImr != null)
                    message.riskIncrImr = String(object.riskIncrImr);
                if (object.riskLevelLimit != null)
                    message.riskLevelLimit = object.riskLevelLimit | 0;
                if (object.priceCoefficientVariation != null)
                    message.priceCoefficientVariation = String(object.priceCoefficientVariation);
                if (object.indexOrigin) {
                    if (!Array.isArray(object.indexOrigin))
                        throw TypeError(".bydfi.contract.Contract.indexOrigin: array expected");
                    message.indexOrigin = [];
                    for (var i = 0; i < object.indexOrigin.length; ++i)
                        message.indexOrigin[i] = String(object.indexOrigin[i]);
                }
                if (object.state != null)
                    message.state = object.state | 0;
                if (object.isNew != null)
                    message.isNew = Boolean(object.isNew);
                if (object.isHot != null)
                    message.isHot = Boolean(object.isHot);
                if (object.isHidden != null)
                    message.isHidden = Boolean(object.isHidden);
                if (object.conceptPlate) {
                    if (!Array.isArray(object.conceptPlate))
                        throw TypeError(".bydfi.contract.Contract.conceptPlate: array expected");
                    message.conceptPlate = [];
                    for (var i = 0; i < object.conceptPlate.length; ++i)
                        message.conceptPlate[i] = String(object.conceptPlate[i]);
                }
                switch (object.riskLimitType) {
                default:
                    if (typeof object.riskLimitType === "number") {
                        message.riskLimitType = object.riskLimitType;
                        break;
                    }
                    break;
                case "RISKLIMIT_TYPE_UNKNOWN":
                case 0:
                    message.riskLimitType = 0;
                    break;
                case "BY_VOLUME":
                case 1:
                    message.riskLimitType = 1;
                    break;
                case "BY_VALUE":
                case 2:
                    message.riskLimitType = 2;
                    break;
                }
                if (object.triggerProtect != null)
                    message.triggerProtect = String(object.triggerProtect);
                if (object.maxNumOrders) {
                    if (!Array.isArray(object.maxNumOrders))
                        throw TypeError(".bydfi.contract.Contract.maxNumOrders: array expected");
                    message.maxNumOrders = [];
                    for (var i = 0; i < object.maxNumOrders.length; ++i)
                        message.maxNumOrders[i] = object.maxNumOrders[i] | 0;
                }
                if (object.depthStepList) {
                    if (!Array.isArray(object.depthStepList))
                        throw TypeError(".bydfi.contract.Contract.depthStepList: array expected");
                    message.depthStepList = [];
                    for (var i = 0; i < object.depthStepList.length; ++i)
                        message.depthStepList[i] = String(object.depthStepList[i]);
                }
                if (object.riskLongShortSwitch != null)
                    message.riskLongShortSwitch = object.riskLongShortSwitch | 0;
                if (object.riskBaseVolLong != null)
                    message.riskBaseVolLong = String(object.riskBaseVolLong);
                if (object.riskIncrVolLong != null)
                    message.riskIncrVolLong = String(object.riskIncrVolLong);
                if (object.riskBaseVolShort != null)
                    message.riskBaseVolShort = String(object.riskBaseVolShort);
                if (object.riskIncrVolShort != null)
                    message.riskIncrVolShort = String(object.riskIncrVolShort);
                if (object.openingTime != null)
                    if ($util.Long)
                        (message.openingTime = $util.Long.fromValue(object.openingTime)).unsigned = false;
                    else if (typeof object.openingTime === "string")
                        message.openingTime = parseInt(object.openingTime, 10);
                    else if (typeof object.openingTime === "number")
                        message.openingTime = object.openingTime;
                    else if (typeof object.openingTime === "object")
                        message.openingTime = new $util.LongBits(object.openingTime.low >>> 0, object.openingTime.high >>> 0).toNumber();
                if (object.openingCountdownOption != null)
                    message.openingCountdownOption = object.openingCountdownOption | 0;
                if (object.conceptPlateId) {
                    if (!Array.isArray(object.conceptPlateId))
                        throw TypeError(".bydfi.contract.Contract.conceptPlateId: array expected");
                    message.conceptPlateId = [];
                    for (var i = 0; i < object.conceptPlateId.length; ++i)
                        message.conceptPlateId[i] = object.conceptPlateId[i] | 0;
                }
                switch (object.riskLimitMode) {
                default:
                    if (typeof object.riskLimitMode === "number") {
                        message.riskLimitMode = object.riskLimitMode;
                        break;
                    }
                    break;
                case "RISK_LIMIT_MODE_UNKNOWN":
                case 0:
                    message.riskLimitMode = 0;
                    break;
                case "INCREASE":
                case 1:
                    message.riskLimitMode = 1;
                    break;
                case "CUSTOM":
                case 2:
                    message.riskLimitMode = 2;
                    break;
                }
                if (object.riskLimitCustom) {
                    if (!Array.isArray(object.riskLimitCustom))
                        throw TypeError(".bydfi.contract.Contract.riskLimitCustom: array expected");
                    message.riskLimitCustom = [];
                    for (var i = 0; i < object.riskLimitCustom.length; ++i) {
                        if (typeof object.riskLimitCustom[i] !== "object")
                            throw TypeError(".bydfi.contract.Contract.riskLimitCustom: object expected");
                        message.riskLimitCustom[i] = $root.bydfi.contract.RiskLimit.fromObject(object.riskLimitCustom[i]);
                    }
                }
                if (object.liquidationFeeRate != null)
                    message.liquidationFeeRate = String(object.liquidationFeeRate);
                if (object.feeRateMode != null)
                    message.feeRateMode = object.feeRateMode | 0;
                if (object.leverageFeeRates) {
                    if (!Array.isArray(object.leverageFeeRates))
                        throw TypeError(".bydfi.contract.Contract.leverageFeeRates: array expected");
                    message.leverageFeeRates = [];
                    for (var i = 0; i < object.leverageFeeRates.length; ++i) {
                        if (typeof object.leverageFeeRates[i] !== "object")
                            throw TypeError(".bydfi.contract.Contract.leverageFeeRates: object expected");
                        message.leverageFeeRates[i] = $root.bydfi.contract.ContractFeeRate.fromObject(object.leverageFeeRates[i]);
                    }
                }
                if (object.tieredFeeRates) {
                    if (!Array.isArray(object.tieredFeeRates))
                        throw TypeError(".bydfi.contract.Contract.tieredFeeRates: array expected");
                    message.tieredFeeRates = [];
                    for (var i = 0; i < object.tieredFeeRates.length; ++i) {
                        if (typeof object.tieredFeeRates[i] !== "object")
                            throw TypeError(".bydfi.contract.Contract.tieredFeeRates: object expected");
                        message.tieredFeeRates[i] = $root.bydfi.contract.ContractFeeRate.fromObject(object.tieredFeeRates[i]);
                    }
                }
                if (object.tieredDealAmount != null)
                    message.tieredDealAmount = String(object.tieredDealAmount);
                if (object.tieredEffectiveDay != null)
                    message.tieredEffectiveDay = object.tieredEffectiveDay | 0;
                if (object.tieredExcludeZeroFee != null)
                    message.tieredExcludeZeroFee = Boolean(object.tieredExcludeZeroFee);
                if (object.tieredAppointContract != null)
                    message.tieredAppointContract = Boolean(object.tieredAppointContract);
                if (object.tieredExcludeContractId != null)
                    message.tieredExcludeContractId = Boolean(object.tieredExcludeContractId);
                if (object.tieredContractIds) {
                    if (!Array.isArray(object.tieredContractIds))
                        throw TypeError(".bydfi.contract.Contract.tieredContractIds: array expected");
                    message.tieredContractIds = [];
                    for (var i = 0; i < object.tieredContractIds.length; ++i)
                        message.tieredContractIds[i] = object.tieredContractIds[i] | 0;
                }
                if (object.tagIdList) {
                    if (!Array.isArray(object.tagIdList))
                        throw TypeError(".bydfi.contract.Contract.tagIdList: array expected");
                    message.tagIdList = [];
                    for (var i = 0; i < object.tagIdList.length; ++i)
                        if ($util.Long)
                            (message.tagIdList[i] = $util.Long.fromValue(object.tagIdList[i])).unsigned = false;
                        else if (typeof object.tagIdList[i] === "string")
                            message.tagIdList[i] = parseInt(object.tagIdList[i], 10);
                        else if (typeof object.tagIdList[i] === "number")
                            message.tagIdList[i] = object.tagIdList[i];
                        else if (typeof object.tagIdList[i] === "object")
                            message.tagIdList[i] = new $util.LongBits(object.tagIdList[i].low >>> 0, object.tagIdList[i].high >>> 0).toNumber();
                }
                return message;
            };

            Contract.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults) {
                    object.indexOrigin = [];
                    object.conceptPlate = [];
                    object.maxNumOrders = [];
                    object.depthStepList = [];
                    object.conceptPlateId = [];
                    object.riskLimitCustom = [];
                    object.leverageFeeRates = [];
                    object.tieredFeeRates = [];
                    object.tieredContractIds = [];
                    object.tagIdList = [];
                }
                if (options.defaults) {
                    object.positionOpenType = 0;
                    object.state = 0;
                    object.riskLimitMode = options.enums === String ? "RISK_LIMIT_MODE_UNKNOWN" : 0;
                    object.liquidationFeeRate = "";
                    object.feeRateMode = 0;
                }
                if (message.symbol != null && message.hasOwnProperty("symbol")) {
                    object.symbol = message.symbol;
                    if (options.oneofs)
                        object._symbol = "symbol";
                }
                if (message.displayName != null && message.hasOwnProperty("displayName")) {
                    object.displayName = message.displayName;
                    if (options.oneofs)
                        object._displayName = "displayName";
                }
                if (message.displayNameEn != null && message.hasOwnProperty("displayNameEn")) {
                    object.displayNameEn = message.displayNameEn;
                    if (options.oneofs)
                        object._displayNameEn = "displayNameEn";
                }
                if (message.positionOpenType != null && message.hasOwnProperty("positionOpenType"))
                    object.positionOpenType = message.positionOpenType;
                if (message.baseCoin != null && message.hasOwnProperty("baseCoin")) {
                    object.baseCoin = message.baseCoin;
                    if (options.oneofs)
                        object._baseCoin = "baseCoin";
                }
                if (message.quoteCoin != null && message.hasOwnProperty("quoteCoin")) {
                    object.quoteCoin = message.quoteCoin;
                    if (options.oneofs)
                        object._quoteCoin = "quoteCoin";
                }
                if (message.baseCoinName != null && message.hasOwnProperty("baseCoinName")) {
                    object.baseCoinName = message.baseCoinName;
                    if (options.oneofs)
                        object._baseCoinName = "baseCoinName";
                }
                if (message.quoteCoinName != null && message.hasOwnProperty("quoteCoinName")) {
                    object.quoteCoinName = message.quoteCoinName;
                    if (options.oneofs)
                        object._quoteCoinName = "quoteCoinName";
                }
                if (message.futureType != null && message.hasOwnProperty("futureType")) {
                    object.futureType = message.futureType;
                    if (options.oneofs)
                        object._futureType = "futureType";
                }
                if (message.settleCoin != null && message.hasOwnProperty("settleCoin")) {
                    object.settleCoin = message.settleCoin;
                    if (options.oneofs)
                        object._settleCoin = "settleCoin";
                }
                if (message.contractSize != null && message.hasOwnProperty("contractSize")) {
                    object.contractSize = message.contractSize;
                    if (options.oneofs)
                        object._contractSize = "contractSize";
                }
                if (message.minLeverage != null && message.hasOwnProperty("minLeverage")) {
                    object.minLeverage = message.minLeverage;
                    if (options.oneofs)
                        object._minLeverage = "minLeverage";
                }
                if (message.maxLeverage != null && message.hasOwnProperty("maxLeverage")) {
                    object.maxLeverage = message.maxLeverage;
                    if (options.oneofs)
                        object._maxLeverage = "maxLeverage";
                }
                if (message.priceScale != null && message.hasOwnProperty("priceScale")) {
                    object.priceScale = message.priceScale;
                    if (options.oneofs)
                        object._priceScale = "priceScale";
                }
                if (message.volScale != null && message.hasOwnProperty("volScale")) {
                    object.volScale = message.volScale;
                    if (options.oneofs)
                        object._volScale = "volScale";
                }
                if (message.amountScale != null && message.hasOwnProperty("amountScale")) {
                    object.amountScale = message.amountScale;
                    if (options.oneofs)
                        object._amountScale = "amountScale";
                }
                if (message.priceUnit != null && message.hasOwnProperty("priceUnit")) {
                    object.priceUnit = message.priceUnit;
                    if (options.oneofs)
                        object._priceUnit = "priceUnit";
                }
                if (message.volUnit != null && message.hasOwnProperty("volUnit")) {
                    object.volUnit = message.volUnit;
                    if (options.oneofs)
                        object._volUnit = "volUnit";
                }
                if (message.minVol != null && message.hasOwnProperty("minVol")) {
                    object.minVol = message.minVol;
                    if (options.oneofs)
                        object._minVol = "minVol";
                }
                if (message.maxVol != null && message.hasOwnProperty("maxVol")) {
                    object.maxVol = message.maxVol;
                    if (options.oneofs)
                        object._maxVol = "maxVol";
                }
                if (message.limitMaxVol != null && message.hasOwnProperty("limitMaxVol")) {
                    object.limitMaxVol = message.limitMaxVol;
                    if (options.oneofs)
                        object._limitMaxVol = "limitMaxVol";
                }
                if (message.bidLimitPriceRate != null && message.hasOwnProperty("bidLimitPriceRate")) {
                    object.bidLimitPriceRate = message.bidLimitPriceRate;
                    if (options.oneofs)
                        object._bidLimitPriceRate = "bidLimitPriceRate";
                }
                if (message.askLimitPriceRate != null && message.hasOwnProperty("askLimitPriceRate")) {
                    object.askLimitPriceRate = message.askLimitPriceRate;
                    if (options.oneofs)
                        object._askLimitPriceRate = "askLimitPriceRate";
                }
                if (message.takerFeeRate != null && message.hasOwnProperty("takerFeeRate")) {
                    object.takerFeeRate = message.takerFeeRate;
                    if (options.oneofs)
                        object._takerFeeRate = "takerFeeRate";
                }
                if (message.makerFeeRate != null && message.hasOwnProperty("makerFeeRate")) {
                    object.makerFeeRate = message.makerFeeRate;
                    if (options.oneofs)
                        object._makerFeeRate = "makerFeeRate";
                }
                if (message.maintenanceMarginRate != null && message.hasOwnProperty("maintenanceMarginRate")) {
                    object.maintenanceMarginRate = message.maintenanceMarginRate;
                    if (options.oneofs)
                        object._maintenanceMarginRate = "maintenanceMarginRate";
                }
                if (message.initialMarginRate != null && message.hasOwnProperty("initialMarginRate")) {
                    object.initialMarginRate = message.initialMarginRate;
                    if (options.oneofs)
                        object._initialMarginRate = "initialMarginRate";
                }
                if (message.riskBaseVol != null && message.hasOwnProperty("riskBaseVol")) {
                    object.riskBaseVol = message.riskBaseVol;
                    if (options.oneofs)
                        object._riskBaseVol = "riskBaseVol";
                }
                if (message.riskIncrVol != null && message.hasOwnProperty("riskIncrVol")) {
                    object.riskIncrVol = message.riskIncrVol;
                    if (options.oneofs)
                        object._riskIncrVol = "riskIncrVol";
                }
                if (message.riskIncrMmr != null && message.hasOwnProperty("riskIncrMmr")) {
                    object.riskIncrMmr = message.riskIncrMmr;
                    if (options.oneofs)
                        object._riskIncrMmr = "riskIncrMmr";
                }
                if (message.riskIncrImr != null && message.hasOwnProperty("riskIncrImr")) {
                    object.riskIncrImr = message.riskIncrImr;
                    if (options.oneofs)
                        object._riskIncrImr = "riskIncrImr";
                }
                if (message.riskLevelLimit != null && message.hasOwnProperty("riskLevelLimit")) {
                    object.riskLevelLimit = message.riskLevelLimit;
                    if (options.oneofs)
                        object._riskLevelLimit = "riskLevelLimit";
                }
                if (message.priceCoefficientVariation != null && message.hasOwnProperty("priceCoefficientVariation")) {
                    object.priceCoefficientVariation = message.priceCoefficientVariation;
                    if (options.oneofs)
                        object._priceCoefficientVariation = "priceCoefficientVariation";
                }
                if (message.indexOrigin && message.indexOrigin.length) {
                    object.indexOrigin = [];
                    for (var j = 0; j < message.indexOrigin.length; ++j)
                        object.indexOrigin[j] = message.indexOrigin[j];
                }
                if (message.state != null && message.hasOwnProperty("state"))
                    object.state = message.state;
                if (message.isNew != null && message.hasOwnProperty("isNew")) {
                    object.isNew = message.isNew;
                    if (options.oneofs)
                        object._isNew = "isNew";
                }
                if (message.isHot != null && message.hasOwnProperty("isHot")) {
                    object.isHot = message.isHot;
                    if (options.oneofs)
                        object._isHot = "isHot";
                }
                if (message.isHidden != null && message.hasOwnProperty("isHidden")) {
                    object.isHidden = message.isHidden;
                    if (options.oneofs)
                        object._isHidden = "isHidden";
                }
                if (message.conceptPlate && message.conceptPlate.length) {
                    object.conceptPlate = [];
                    for (var j = 0; j < message.conceptPlate.length; ++j)
                        object.conceptPlate[j] = message.conceptPlate[j];
                }
                if (message.riskLimitType != null && message.hasOwnProperty("riskLimitType")) {
                    object.riskLimitType = options.enums === String ? $root.bydfi.contract.RiskLimitType[message.riskLimitType] === undefined ? message.riskLimitType : $root.bydfi.contract.RiskLimitType[message.riskLimitType] : message.riskLimitType;
                    if (options.oneofs)
                        object._riskLimitType = "riskLimitType";
                }
                if (message.triggerProtect != null && message.hasOwnProperty("triggerProtect")) {
                    object.triggerProtect = message.triggerProtect;
                    if (options.oneofs)
                        object._triggerProtect = "triggerProtect";
                }
                if (message.maxNumOrders && message.maxNumOrders.length) {
                    object.maxNumOrders = [];
                    for (var j = 0; j < message.maxNumOrders.length; ++j)
                        object.maxNumOrders[j] = message.maxNumOrders[j];
                }
                if (message.depthStepList && message.depthStepList.length) {
                    object.depthStepList = [];
                    for (var j = 0; j < message.depthStepList.length; ++j)
                        object.depthStepList[j] = message.depthStepList[j];
                }
                if (message.riskLongShortSwitch != null && message.hasOwnProperty("riskLongShortSwitch")) {
                    object.riskLongShortSwitch = message.riskLongShortSwitch;
                    if (options.oneofs)
                        object._riskLongShortSwitch = "riskLongShortSwitch";
                }
                if (message.riskBaseVolLong != null && message.hasOwnProperty("riskBaseVolLong")) {
                    object.riskBaseVolLong = message.riskBaseVolLong;
                    if (options.oneofs)
                        object._riskBaseVolLong = "riskBaseVolLong";
                }
                if (message.riskIncrVolLong != null && message.hasOwnProperty("riskIncrVolLong")) {
                    object.riskIncrVolLong = message.riskIncrVolLong;
                    if (options.oneofs)
                        object._riskIncrVolLong = "riskIncrVolLong";
                }
                if (message.riskBaseVolShort != null && message.hasOwnProperty("riskBaseVolShort")) {
                    object.riskBaseVolShort = message.riskBaseVolShort;
                    if (options.oneofs)
                        object._riskBaseVolShort = "riskBaseVolShort";
                }
                if (message.riskIncrVolShort != null && message.hasOwnProperty("riskIncrVolShort")) {
                    object.riskIncrVolShort = message.riskIncrVolShort;
                    if (options.oneofs)
                        object._riskIncrVolShort = "riskIncrVolShort";
                }
                if (message.openingTime != null && message.hasOwnProperty("openingTime")) {
                    if (typeof message.openingTime === "number")
                        object.openingTime = options.longs === String ? String(message.openingTime) : message.openingTime;
                    else
                        object.openingTime = options.longs === String ? $util.Long.prototype.toString.call(message.openingTime) : options.longs === Number ? new $util.LongBits(message.openingTime.low >>> 0, message.openingTime.high >>> 0).toNumber() : message.openingTime;
                    if (options.oneofs)
                        object._openingTime = "openingTime";
                }
                if (message.openingCountdownOption != null && message.hasOwnProperty("openingCountdownOption")) {
                    object.openingCountdownOption = message.openingCountdownOption;
                    if (options.oneofs)
                        object._openingCountdownOption = "openingCountdownOption";
                }
                if (message.conceptPlateId && message.conceptPlateId.length) {
                    object.conceptPlateId = [];
                    for (var j = 0; j < message.conceptPlateId.length; ++j)
                        object.conceptPlateId[j] = message.conceptPlateId[j];
                }
                if (message.riskLimitMode != null && message.hasOwnProperty("riskLimitMode"))
                    object.riskLimitMode = options.enums === String ? $root.bydfi.contract.RiskLimitMode[message.riskLimitMode] === undefined ? message.riskLimitMode : $root.bydfi.contract.RiskLimitMode[message.riskLimitMode] : message.riskLimitMode;
                if (message.riskLimitCustom && message.riskLimitCustom.length) {
                    object.riskLimitCustom = [];
                    for (var j = 0; j < message.riskLimitCustom.length; ++j)
                        object.riskLimitCustom[j] = $root.bydfi.contract.RiskLimit.toObject(message.riskLimitCustom[j], options);
                }
                if (message.liquidationFeeRate != null && message.hasOwnProperty("liquidationFeeRate"))
                    object.liquidationFeeRate = message.liquidationFeeRate;
                if (message.feeRateMode != null && message.hasOwnProperty("feeRateMode"))
                    object.feeRateMode = message.feeRateMode;
                if (message.leverageFeeRates && message.leverageFeeRates.length) {
                    object.leverageFeeRates = [];
                    for (var j = 0; j < message.leverageFeeRates.length; ++j)
                        object.leverageFeeRates[j] = $root.bydfi.contract.ContractFeeRate.toObject(message.leverageFeeRates[j], options);
                }
                if (message.tieredFeeRates && message.tieredFeeRates.length) {
                    object.tieredFeeRates = [];
                    for (var j = 0; j < message.tieredFeeRates.length; ++j)
                        object.tieredFeeRates[j] = $root.bydfi.contract.ContractFeeRate.toObject(message.tieredFeeRates[j], options);
                }
                if (message.tieredDealAmount != null && message.hasOwnProperty("tieredDealAmount")) {
                    object.tieredDealAmount = message.tieredDealAmount;
                    if (options.oneofs)
                        object._tieredDealAmount = "tieredDealAmount";
                }
                if (message.tieredEffectiveDay != null && message.hasOwnProperty("tieredEffectiveDay")) {
                    object.tieredEffectiveDay = message.tieredEffectiveDay;
                    if (options.oneofs)
                        object._tieredEffectiveDay = "tieredEffectiveDay";
                }
                if (message.tieredExcludeZeroFee != null && message.hasOwnProperty("tieredExcludeZeroFee")) {
                    object.tieredExcludeZeroFee = message.tieredExcludeZeroFee;
                    if (options.oneofs)
                        object._tieredExcludeZeroFee = "tieredExcludeZeroFee";
                }
                if (message.tieredAppointContract != null && message.hasOwnProperty("tieredAppointContract")) {
                    object.tieredAppointContract = message.tieredAppointContract;
                    if (options.oneofs)
                        object._tieredAppointContract = "tieredAppointContract";
                }
                if (message.tieredExcludeContractId != null && message.hasOwnProperty("tieredExcludeContractId")) {
                    object.tieredExcludeContractId = message.tieredExcludeContractId;
                    if (options.oneofs)
                        object._tieredExcludeContractId = "tieredExcludeContractId";
                }
                if (message.tieredContractIds && message.tieredContractIds.length) {
                    object.tieredContractIds = [];
                    for (var j = 0; j < message.tieredContractIds.length; ++j)
                        object.tieredContractIds[j] = message.tieredContractIds[j];
                }
                if (message.tagIdList && message.tagIdList.length) {
                    object.tagIdList = [];
                    for (var j = 0; j < message.tagIdList.length; ++j)
                        if (typeof message.tagIdList[j] === "number")
                            object.tagIdList[j] = options.longs === String ? String(message.tagIdList[j]) : message.tagIdList[j];
                        else
                            object.tagIdList[j] = options.longs === String ? $util.Long.prototype.toString.call(message.tagIdList[j]) : options.longs === Number ? new $util.LongBits(message.tagIdList[j].low >>> 0, message.tagIdList[j].high >>> 0).toNumber() : message.tagIdList[j];
                }
                return object;
            };

            Contract.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return Contract;
        })();

        contract.ContractBlackWhite = (function() {

            function ContractBlackWhite(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            ContractBlackWhite.prototype.configType = "";
            ContractBlackWhite.prototype.listType = "";

            ContractBlackWhite.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.ContractBlackWhite();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.configType = reader.string();
                            break;
                        }
                    case 2: {
                            message.listType = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            ContractBlackWhite.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.ContractBlackWhite)
                    return object;
                var message = new $root.bydfi.contract.ContractBlackWhite();
                if (object.configType != null)
                    message.configType = String(object.configType);
                if (object.listType != null)
                    message.listType = String(object.listType);
                return message;
            };

            ContractBlackWhite.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.configType = "";
                    object.listType = "";
                }
                if (message.configType != null && message.hasOwnProperty("configType"))
                    object.configType = message.configType;
                if (message.listType != null && message.hasOwnProperty("listType"))
                    object.listType = message.listType;
                return object;
            };

            ContractBlackWhite.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return ContractBlackWhite;
        })();

        contract.ContractExtra = (function() {

            function ContractExtra(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            ContractExtra.prototype.symbol = null;
            ContractExtra.prototype.triggerProtect = "";
            ContractExtra.prototype.appraisal = 0;
            ContractExtra.prototype.showAppraisalCountdown = 0;
            ContractExtra.prototype.appraisalEndTime = null;
            ContractExtra.prototype.automaticDelivery = 0;
            ContractExtra.prototype.deliveryTime = null;
            ContractExtra.prototype.deliveryPriceTrend = null;
            ContractExtra.prototype.type = null;
            ContractExtra.prototype.stopOnlyFair = false;
            ContractExtra.prototype.preMarket = null;
            ContractExtra.prototype.typeLabel = null;
            ContractExtra.prototype.riskLimitRate = null;

            var $oneOfFields;

            Object.defineProperty(ContractExtra.prototype, "_symbol", {
                get: $util.oneOfGetter($oneOfFields = ["symbol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractExtra.prototype, "_appraisalEndTime", {
                get: $util.oneOfGetter($oneOfFields = ["appraisalEndTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractExtra.prototype, "_deliveryTime", {
                get: $util.oneOfGetter($oneOfFields = ["deliveryTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractExtra.prototype, "_deliveryPriceTrend", {
                get: $util.oneOfGetter($oneOfFields = ["deliveryPriceTrend"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractExtra.prototype, "_type", {
                get: $util.oneOfGetter($oneOfFields = ["type"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractExtra.prototype, "_preMarket", {
                get: $util.oneOfGetter($oneOfFields = ["preMarket"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractExtra.prototype, "_typeLabel", {
                get: $util.oneOfGetter($oneOfFields = ["typeLabel"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractExtra.prototype, "_riskLimitRate", {
                get: $util.oneOfGetter($oneOfFields = ["riskLimitRate"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            ContractExtra.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.ContractExtra();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.triggerProtect = reader.string();
                            break;
                        }
                    case 3: {
                            message.appraisal = reader.int32();
                            break;
                        }
                    case 4: {
                            message.showAppraisalCountdown = reader.int32();
                            break;
                        }
                    case 5: {
                            message.appraisalEndTime = reader.int64();
                            break;
                        }
                    case 6: {
                            message.automaticDelivery = reader.int32();
                            break;
                        }
                    case 7: {
                            message.deliveryTime = reader.int64();
                            break;
                        }
                    case 8: {
                            message.deliveryPriceTrend = reader.int32();
                            break;
                        }
                    case 9: {
                            message.type = reader.int32();
                            break;
                        }
                    case 10: {
                            message.stopOnlyFair = reader.bool();
                            break;
                        }
                    case 11: {
                            message.preMarket = reader.bool();
                            break;
                        }
                    case 12: {
                            message.typeLabel = reader.int32();
                            break;
                        }
                    case 13: {
                            message.riskLimitRate = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            ContractExtra.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.ContractExtra)
                    return object;
                var message = new $root.bydfi.contract.ContractExtra();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.triggerProtect != null)
                    message.triggerProtect = String(object.triggerProtect);
                if (object.appraisal != null)
                    message.appraisal = object.appraisal | 0;
                if (object.showAppraisalCountdown != null)
                    message.showAppraisalCountdown = object.showAppraisalCountdown | 0;
                if (object.appraisalEndTime != null)
                    if ($util.Long)
                        (message.appraisalEndTime = $util.Long.fromValue(object.appraisalEndTime)).unsigned = false;
                    else if (typeof object.appraisalEndTime === "string")
                        message.appraisalEndTime = parseInt(object.appraisalEndTime, 10);
                    else if (typeof object.appraisalEndTime === "number")
                        message.appraisalEndTime = object.appraisalEndTime;
                    else if (typeof object.appraisalEndTime === "object")
                        message.appraisalEndTime = new $util.LongBits(object.appraisalEndTime.low >>> 0, object.appraisalEndTime.high >>> 0).toNumber();
                if (object.automaticDelivery != null)
                    message.automaticDelivery = object.automaticDelivery | 0;
                if (object.deliveryTime != null)
                    if ($util.Long)
                        (message.deliveryTime = $util.Long.fromValue(object.deliveryTime)).unsigned = false;
                    else if (typeof object.deliveryTime === "string")
                        message.deliveryTime = parseInt(object.deliveryTime, 10);
                    else if (typeof object.deliveryTime === "number")
                        message.deliveryTime = object.deliveryTime;
                    else if (typeof object.deliveryTime === "object")
                        message.deliveryTime = new $util.LongBits(object.deliveryTime.low >>> 0, object.deliveryTime.high >>> 0).toNumber();
                if (object.deliveryPriceTrend != null)
                    message.deliveryPriceTrend = object.deliveryPriceTrend | 0;
                if (object.type != null)
                    message.type = object.type | 0;
                if (object.stopOnlyFair != null)
                    message.stopOnlyFair = Boolean(object.stopOnlyFair);
                if (object.preMarket != null)
                    message.preMarket = Boolean(object.preMarket);
                if (object.typeLabel != null)
                    message.typeLabel = object.typeLabel | 0;
                if (object.riskLimitRate != null)
                    message.riskLimitRate = String(object.riskLimitRate);
                return message;
            };

            ContractExtra.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.triggerProtect = "";
                    object.appraisal = 0;
                    object.showAppraisalCountdown = 0;
                    object.automaticDelivery = 0;
                    object.stopOnlyFair = false;
                }
                if (message.symbol != null && message.hasOwnProperty("symbol")) {
                    object.symbol = message.symbol;
                    if (options.oneofs)
                        object._symbol = "symbol";
                }
                if (message.triggerProtect != null && message.hasOwnProperty("triggerProtect"))
                    object.triggerProtect = message.triggerProtect;
                if (message.appraisal != null && message.hasOwnProperty("appraisal"))
                    object.appraisal = message.appraisal;
                if (message.showAppraisalCountdown != null && message.hasOwnProperty("showAppraisalCountdown"))
                    object.showAppraisalCountdown = message.showAppraisalCountdown;
                if (message.appraisalEndTime != null && message.hasOwnProperty("appraisalEndTime")) {
                    if (typeof message.appraisalEndTime === "number")
                        object.appraisalEndTime = options.longs === String ? String(message.appraisalEndTime) : message.appraisalEndTime;
                    else
                        object.appraisalEndTime = options.longs === String ? $util.Long.prototype.toString.call(message.appraisalEndTime) : options.longs === Number ? new $util.LongBits(message.appraisalEndTime.low >>> 0, message.appraisalEndTime.high >>> 0).toNumber() : message.appraisalEndTime;
                    if (options.oneofs)
                        object._appraisalEndTime = "appraisalEndTime";
                }
                if (message.automaticDelivery != null && message.hasOwnProperty("automaticDelivery"))
                    object.automaticDelivery = message.automaticDelivery;
                if (message.deliveryTime != null && message.hasOwnProperty("deliveryTime")) {
                    if (typeof message.deliveryTime === "number")
                        object.deliveryTime = options.longs === String ? String(message.deliveryTime) : message.deliveryTime;
                    else
                        object.deliveryTime = options.longs === String ? $util.Long.prototype.toString.call(message.deliveryTime) : options.longs === Number ? new $util.LongBits(message.deliveryTime.low >>> 0, message.deliveryTime.high >>> 0).toNumber() : message.deliveryTime;
                    if (options.oneofs)
                        object._deliveryTime = "deliveryTime";
                }
                if (message.deliveryPriceTrend != null && message.hasOwnProperty("deliveryPriceTrend")) {
                    object.deliveryPriceTrend = message.deliveryPriceTrend;
                    if (options.oneofs)
                        object._deliveryPriceTrend = "deliveryPriceTrend";
                }
                if (message.type != null && message.hasOwnProperty("type")) {
                    object.type = message.type;
                    if (options.oneofs)
                        object._type = "type";
                }
                if (message.stopOnlyFair != null && message.hasOwnProperty("stopOnlyFair"))
                    object.stopOnlyFair = message.stopOnlyFair;
                if (message.preMarket != null && message.hasOwnProperty("preMarket")) {
                    object.preMarket = message.preMarket;
                    if (options.oneofs)
                        object._preMarket = "preMarket";
                }
                if (message.typeLabel != null && message.hasOwnProperty("typeLabel")) {
                    object.typeLabel = message.typeLabel;
                    if (options.oneofs)
                        object._typeLabel = "typeLabel";
                }
                if (message.riskLimitRate != null && message.hasOwnProperty("riskLimitRate")) {
                    object.riskLimitRate = message.riskLimitRate;
                    if (options.oneofs)
                        object._riskLimitRate = "riskLimitRate";
                }
                return object;
            };

            ContractExtra.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return ContractExtra;
        })();

        contract.ContractFeeRate = (function() {

            function ContractFeeRate(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            ContractFeeRate.prototype.minLeverage = null;
            ContractFeeRate.prototype.maxLeverage = null;
            ContractFeeRate.prototype.takerFeeRate = "";
            ContractFeeRate.prototype.makerFeeRate = "";
            ContractFeeRate.prototype.minTieredDealAmount = null;
            ContractFeeRate.prototype.maxTieredDealAmount = null;

            var $oneOfFields;

            Object.defineProperty(ContractFeeRate.prototype, "_minLeverage", {
                get: $util.oneOfGetter($oneOfFields = ["minLeverage"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractFeeRate.prototype, "_maxLeverage", {
                get: $util.oneOfGetter($oneOfFields = ["maxLeverage"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractFeeRate.prototype, "_minTieredDealAmount", {
                get: $util.oneOfGetter($oneOfFields = ["minTieredDealAmount"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractFeeRate.prototype, "_maxTieredDealAmount", {
                get: $util.oneOfGetter($oneOfFields = ["maxTieredDealAmount"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            ContractFeeRate.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.ContractFeeRate();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.minLeverage = reader.int32();
                            break;
                        }
                    case 2: {
                            message.maxLeverage = reader.int32();
                            break;
                        }
                    case 3: {
                            message.takerFeeRate = reader.string();
                            break;
                        }
                    case 4: {
                            message.makerFeeRate = reader.string();
                            break;
                        }
                    case 5: {
                            message.minTieredDealAmount = reader.string();
                            break;
                        }
                    case 6: {
                            message.maxTieredDealAmount = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            ContractFeeRate.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.ContractFeeRate)
                    return object;
                var message = new $root.bydfi.contract.ContractFeeRate();
                if (object.minLeverage != null)
                    message.minLeverage = object.minLeverage | 0;
                if (object.maxLeverage != null)
                    message.maxLeverage = object.maxLeverage | 0;
                if (object.takerFeeRate != null)
                    message.takerFeeRate = String(object.takerFeeRate);
                if (object.makerFeeRate != null)
                    message.makerFeeRate = String(object.makerFeeRate);
                if (object.minTieredDealAmount != null)
                    message.minTieredDealAmount = String(object.minTieredDealAmount);
                if (object.maxTieredDealAmount != null)
                    message.maxTieredDealAmount = String(object.maxTieredDealAmount);
                return message;
            };

            ContractFeeRate.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.takerFeeRate = "";
                    object.makerFeeRate = "";
                }
                if (message.minLeverage != null && message.hasOwnProperty("minLeverage")) {
                    object.minLeverage = message.minLeverage;
                    if (options.oneofs)
                        object._minLeverage = "minLeverage";
                }
                if (message.maxLeverage != null && message.hasOwnProperty("maxLeverage")) {
                    object.maxLeverage = message.maxLeverage;
                    if (options.oneofs)
                        object._maxLeverage = "maxLeverage";
                }
                if (message.takerFeeRate != null && message.hasOwnProperty("takerFeeRate"))
                    object.takerFeeRate = message.takerFeeRate;
                if (message.makerFeeRate != null && message.hasOwnProperty("makerFeeRate"))
                    object.makerFeeRate = message.makerFeeRate;
                if (message.minTieredDealAmount != null && message.hasOwnProperty("minTieredDealAmount")) {
                    object.minTieredDealAmount = message.minTieredDealAmount;
                    if (options.oneofs)
                        object._minTieredDealAmount = "minTieredDealAmount";
                }
                if (message.maxTieredDealAmount != null && message.hasOwnProperty("maxTieredDealAmount")) {
                    object.maxTieredDealAmount = message.maxTieredDealAmount;
                    if (options.oneofs)
                        object._maxTieredDealAmount = "maxTieredDealAmount";
                }
                return object;
            };

            ContractFeeRate.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return ContractFeeRate;
        })();

        contract.ContractPlanOrder = (function() {

            function ContractPlanOrder(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            ContractPlanOrder.prototype.id = null;
            ContractPlanOrder.prototype.symbol = "";
            ContractPlanOrder.prototype.leverage = null;
            ContractPlanOrder.prototype.side = 0;
            ContractPlanOrder.prototype.triggerPrice = null;
            ContractPlanOrder.prototype.price = null;
            ContractPlanOrder.prototype.vol = null;
            ContractPlanOrder.prototype.openType = null;
            ContractPlanOrder.prototype.triggerType = 0;
            ContractPlanOrder.prototype.state = 0;
            ContractPlanOrder.prototype.executeCycle = null;
            ContractPlanOrder.prototype.trend = 0;
            ContractPlanOrder.prototype.orderType = 0;
            ContractPlanOrder.prototype.orderId = null;
            ContractPlanOrder.prototype.errorCode = null;
            ContractPlanOrder.prototype.marketOrderLevel = null;
            ContractPlanOrder.prototype.createTime = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            ContractPlanOrder.prototype.updateTime = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            ContractPlanOrder.prototype.positionMode = null;
            ContractPlanOrder.prototype.lossTrend = null;
            ContractPlanOrder.prototype.profitTrend = null;
            ContractPlanOrder.prototype.stopLossPrice = null;
            ContractPlanOrder.prototype.takeProfitPrice = null;
            ContractPlanOrder.prototype.reduceOnly = false;
            ContractPlanOrder.prototype.ensureStopLoss = null;
            ContractPlanOrder.prototype.extraTakerFeeRate = null;

            var $oneOfFields;

            Object.defineProperty(ContractPlanOrder.prototype, "_id", {
                get: $util.oneOfGetter($oneOfFields = ["id"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_leverage", {
                get: $util.oneOfGetter($oneOfFields = ["leverage"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_triggerPrice", {
                get: $util.oneOfGetter($oneOfFields = ["triggerPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_price", {
                get: $util.oneOfGetter($oneOfFields = ["price"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_vol", {
                get: $util.oneOfGetter($oneOfFields = ["vol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_openType", {
                get: $util.oneOfGetter($oneOfFields = ["openType"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_executeCycle", {
                get: $util.oneOfGetter($oneOfFields = ["executeCycle"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_orderId", {
                get: $util.oneOfGetter($oneOfFields = ["orderId"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_errorCode", {
                get: $util.oneOfGetter($oneOfFields = ["errorCode"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_marketOrderLevel", {
                get: $util.oneOfGetter($oneOfFields = ["marketOrderLevel"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_positionMode", {
                get: $util.oneOfGetter($oneOfFields = ["positionMode"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_lossTrend", {
                get: $util.oneOfGetter($oneOfFields = ["lossTrend"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_profitTrend", {
                get: $util.oneOfGetter($oneOfFields = ["profitTrend"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_stopLossPrice", {
                get: $util.oneOfGetter($oneOfFields = ["stopLossPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_takeProfitPrice", {
                get: $util.oneOfGetter($oneOfFields = ["takeProfitPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_ensureStopLoss", {
                get: $util.oneOfGetter($oneOfFields = ["ensureStopLoss"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractPlanOrder.prototype, "_extraTakerFeeRate", {
                get: $util.oneOfGetter($oneOfFields = ["extraTakerFeeRate"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            ContractPlanOrder.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.ContractPlanOrder();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.id = reader.string();
                            break;
                        }
                    case 2: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 3: {
                            message.leverage = reader.int32();
                            break;
                        }
                    case 4: {
                            message.side = reader.int32();
                            break;
                        }
                    case 5: {
                            message.triggerPrice = reader.string();
                            break;
                        }
                    case 6: {
                            message.price = reader.string();
                            break;
                        }
                    case 7: {
                            message.vol = reader.string();
                            break;
                        }
                    case 8: {
                            message.openType = reader.int32();
                            break;
                        }
                    case 9: {
                            message.triggerType = reader.int32();
                            break;
                        }
                    case 10: {
                            message.state = reader.int32();
                            break;
                        }
                    case 11: {
                            message.executeCycle = reader.int32();
                            break;
                        }
                    case 12: {
                            message.trend = reader.int32();
                            break;
                        }
                    case 13: {
                            message.orderType = reader.int32();
                            break;
                        }
                    case 14: {
                            message.orderId = reader.string();
                            break;
                        }
                    case 15: {
                            message.errorCode = reader.int32();
                            break;
                        }
                    case 16: {
                            message.marketOrderLevel = reader.int32();
                            break;
                        }
                    case 17: {
                            message.createTime = reader.int64();
                            break;
                        }
                    case 18: {
                            message.updateTime = reader.int64();
                            break;
                        }
                    case 19: {
                            message.positionMode = reader.int32();
                            break;
                        }
                    case 20: {
                            message.lossTrend = reader.int32();
                            break;
                        }
                    case 21: {
                            message.profitTrend = reader.int32();
                            break;
                        }
                    case 22: {
                            message.stopLossPrice = reader.string();
                            break;
                        }
                    case 23: {
                            message.takeProfitPrice = reader.string();
                            break;
                        }
                    case 24: {
                            message.reduceOnly = reader.bool();
                            break;
                        }
                    case 25: {
                            message.ensureStopLoss = reader.int32();
                            break;
                        }
                    case 26: {
                            message.extraTakerFeeRate = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            ContractPlanOrder.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.ContractPlanOrder)
                    return object;
                var message = new $root.bydfi.contract.ContractPlanOrder();
                if (object.id != null)
                    message.id = String(object.id);
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.leverage != null)
                    message.leverage = object.leverage | 0;
                if (object.side != null)
                    message.side = object.side | 0;
                if (object.triggerPrice != null)
                    message.triggerPrice = String(object.triggerPrice);
                if (object.price != null)
                    message.price = String(object.price);
                if (object.vol != null)
                    message.vol = String(object.vol);
                if (object.openType != null)
                    message.openType = object.openType | 0;
                if (object.triggerType != null)
                    message.triggerType = object.triggerType | 0;
                if (object.state != null)
                    message.state = object.state | 0;
                if (object.executeCycle != null)
                    message.executeCycle = object.executeCycle | 0;
                if (object.trend != null)
                    message.trend = object.trend | 0;
                if (object.orderType != null)
                    message.orderType = object.orderType | 0;
                if (object.orderId != null)
                    message.orderId = String(object.orderId);
                if (object.errorCode != null)
                    message.errorCode = object.errorCode | 0;
                if (object.marketOrderLevel != null)
                    message.marketOrderLevel = object.marketOrderLevel | 0;
                if (object.createTime != null)
                    if ($util.Long)
                        (message.createTime = $util.Long.fromValue(object.createTime)).unsigned = false;
                    else if (typeof object.createTime === "string")
                        message.createTime = parseInt(object.createTime, 10);
                    else if (typeof object.createTime === "number")
                        message.createTime = object.createTime;
                    else if (typeof object.createTime === "object")
                        message.createTime = new $util.LongBits(object.createTime.low >>> 0, object.createTime.high >>> 0).toNumber();
                if (object.updateTime != null)
                    if ($util.Long)
                        (message.updateTime = $util.Long.fromValue(object.updateTime)).unsigned = false;
                    else if (typeof object.updateTime === "string")
                        message.updateTime = parseInt(object.updateTime, 10);
                    else if (typeof object.updateTime === "number")
                        message.updateTime = object.updateTime;
                    else if (typeof object.updateTime === "object")
                        message.updateTime = new $util.LongBits(object.updateTime.low >>> 0, object.updateTime.high >>> 0).toNumber();
                if (object.positionMode != null)
                    message.positionMode = object.positionMode | 0;
                if (object.lossTrend != null)
                    message.lossTrend = object.lossTrend | 0;
                if (object.profitTrend != null)
                    message.profitTrend = object.profitTrend | 0;
                if (object.stopLossPrice != null)
                    message.stopLossPrice = String(object.stopLossPrice);
                if (object.takeProfitPrice != null)
                    message.takeProfitPrice = String(object.takeProfitPrice);
                if (object.reduceOnly != null)
                    message.reduceOnly = Boolean(object.reduceOnly);
                if (object.ensureStopLoss != null)
                    message.ensureStopLoss = object.ensureStopLoss | 0;
                if (object.extraTakerFeeRate != null)
                    message.extraTakerFeeRate = String(object.extraTakerFeeRate);
                return message;
            };

            ContractPlanOrder.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.side = 0;
                    object.triggerType = 0;
                    object.state = 0;
                    object.trend = 0;
                    object.orderType = 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.createTime = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.createTime = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.updateTime = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.updateTime = options.longs === String ? "0" : 0;
                    object.reduceOnly = false;
                }
                if (message.id != null && message.hasOwnProperty("id")) {
                    object.id = message.id;
                    if (options.oneofs)
                        object._id = "id";
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.leverage != null && message.hasOwnProperty("leverage")) {
                    object.leverage = message.leverage;
                    if (options.oneofs)
                        object._leverage = "leverage";
                }
                if (message.side != null && message.hasOwnProperty("side"))
                    object.side = message.side;
                if (message.triggerPrice != null && message.hasOwnProperty("triggerPrice")) {
                    object.triggerPrice = message.triggerPrice;
                    if (options.oneofs)
                        object._triggerPrice = "triggerPrice";
                }
                if (message.price != null && message.hasOwnProperty("price")) {
                    object.price = message.price;
                    if (options.oneofs)
                        object._price = "price";
                }
                if (message.vol != null && message.hasOwnProperty("vol")) {
                    object.vol = message.vol;
                    if (options.oneofs)
                        object._vol = "vol";
                }
                if (message.openType != null && message.hasOwnProperty("openType")) {
                    object.openType = message.openType;
                    if (options.oneofs)
                        object._openType = "openType";
                }
                if (message.triggerType != null && message.hasOwnProperty("triggerType"))
                    object.triggerType = message.triggerType;
                if (message.state != null && message.hasOwnProperty("state"))
                    object.state = message.state;
                if (message.executeCycle != null && message.hasOwnProperty("executeCycle")) {
                    object.executeCycle = message.executeCycle;
                    if (options.oneofs)
                        object._executeCycle = "executeCycle";
                }
                if (message.trend != null && message.hasOwnProperty("trend"))
                    object.trend = message.trend;
                if (message.orderType != null && message.hasOwnProperty("orderType"))
                    object.orderType = message.orderType;
                if (message.orderId != null && message.hasOwnProperty("orderId")) {
                    object.orderId = message.orderId;
                    if (options.oneofs)
                        object._orderId = "orderId";
                }
                if (message.errorCode != null && message.hasOwnProperty("errorCode")) {
                    object.errorCode = message.errorCode;
                    if (options.oneofs)
                        object._errorCode = "errorCode";
                }
                if (message.marketOrderLevel != null && message.hasOwnProperty("marketOrderLevel")) {
                    object.marketOrderLevel = message.marketOrderLevel;
                    if (options.oneofs)
                        object._marketOrderLevel = "marketOrderLevel";
                }
                if (message.createTime != null && message.hasOwnProperty("createTime"))
                    if (typeof message.createTime === "number")
                        object.createTime = options.longs === String ? String(message.createTime) : message.createTime;
                    else
                        object.createTime = options.longs === String ? $util.Long.prototype.toString.call(message.createTime) : options.longs === Number ? new $util.LongBits(message.createTime.low >>> 0, message.createTime.high >>> 0).toNumber() : message.createTime;
                if (message.updateTime != null && message.hasOwnProperty("updateTime"))
                    if (typeof message.updateTime === "number")
                        object.updateTime = options.longs === String ? String(message.updateTime) : message.updateTime;
                    else
                        object.updateTime = options.longs === String ? $util.Long.prototype.toString.call(message.updateTime) : options.longs === Number ? new $util.LongBits(message.updateTime.low >>> 0, message.updateTime.high >>> 0).toNumber() : message.updateTime;
                if (message.positionMode != null && message.hasOwnProperty("positionMode")) {
                    object.positionMode = message.positionMode;
                    if (options.oneofs)
                        object._positionMode = "positionMode";
                }
                if (message.lossTrend != null && message.hasOwnProperty("lossTrend")) {
                    object.lossTrend = message.lossTrend;
                    if (options.oneofs)
                        object._lossTrend = "lossTrend";
                }
                if (message.profitTrend != null && message.hasOwnProperty("profitTrend")) {
                    object.profitTrend = message.profitTrend;
                    if (options.oneofs)
                        object._profitTrend = "profitTrend";
                }
                if (message.stopLossPrice != null && message.hasOwnProperty("stopLossPrice")) {
                    object.stopLossPrice = message.stopLossPrice;
                    if (options.oneofs)
                        object._stopLossPrice = "stopLossPrice";
                }
                if (message.takeProfitPrice != null && message.hasOwnProperty("takeProfitPrice")) {
                    object.takeProfitPrice = message.takeProfitPrice;
                    if (options.oneofs)
                        object._takeProfitPrice = "takeProfitPrice";
                }
                if (message.reduceOnly != null && message.hasOwnProperty("reduceOnly"))
                    object.reduceOnly = message.reduceOnly;
                if (message.ensureStopLoss != null && message.hasOwnProperty("ensureStopLoss")) {
                    object.ensureStopLoss = message.ensureStopLoss;
                    if (options.oneofs)
                        object._ensureStopLoss = "ensureStopLoss";
                }
                if (message.extraTakerFeeRate != null && message.hasOwnProperty("extraTakerFeeRate")) {
                    object.extraTakerFeeRate = message.extraTakerFeeRate;
                    if (options.oneofs)
                        object._extraTakerFeeRate = "extraTakerFeeRate";
                }
                return object;
            };

            ContractPlanOrder.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return ContractPlanOrder;
        })();

        contract.ContractStopOrder = (function() {

            function ContractStopOrder(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            ContractStopOrder.prototype.symbol = "";
            ContractStopOrder.prototype.orderId = "";
            ContractStopOrder.prototype.lossTrend = null;
            ContractStopOrder.prototype.profitTrend = null;
            ContractStopOrder.prototype.stopLossPrice = null;
            ContractStopOrder.prototype.takeProfitPrice = null;
            ContractStopOrder.prototype.ensureStopLoss = null;
            ContractStopOrder.prototype.extraTakerFeeRate = null;

            var $oneOfFields;

            Object.defineProperty(ContractStopOrder.prototype, "_lossTrend", {
                get: $util.oneOfGetter($oneOfFields = ["lossTrend"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopOrder.prototype, "_profitTrend", {
                get: $util.oneOfGetter($oneOfFields = ["profitTrend"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopOrder.prototype, "_stopLossPrice", {
                get: $util.oneOfGetter($oneOfFields = ["stopLossPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopOrder.prototype, "_takeProfitPrice", {
                get: $util.oneOfGetter($oneOfFields = ["takeProfitPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopOrder.prototype, "_ensureStopLoss", {
                get: $util.oneOfGetter($oneOfFields = ["ensureStopLoss"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopOrder.prototype, "_extraTakerFeeRate", {
                get: $util.oneOfGetter($oneOfFields = ["extraTakerFeeRate"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            ContractStopOrder.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.ContractStopOrder();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.orderId = reader.string();
                            break;
                        }
                    case 3: {
                            message.lossTrend = reader.int32();
                            break;
                        }
                    case 4: {
                            message.profitTrend = reader.int32();
                            break;
                        }
                    case 5: {
                            message.stopLossPrice = reader.string();
                            break;
                        }
                    case 6: {
                            message.takeProfitPrice = reader.string();
                            break;
                        }
                    case 7: {
                            message.ensureStopLoss = reader.int32();
                            break;
                        }
                    case 8: {
                            message.extraTakerFeeRate = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            ContractStopOrder.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.ContractStopOrder)
                    return object;
                var message = new $root.bydfi.contract.ContractStopOrder();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.orderId != null)
                    message.orderId = String(object.orderId);
                if (object.lossTrend != null)
                    message.lossTrend = object.lossTrend | 0;
                if (object.profitTrend != null)
                    message.profitTrend = object.profitTrend | 0;
                if (object.stopLossPrice != null)
                    message.stopLossPrice = String(object.stopLossPrice);
                if (object.takeProfitPrice != null)
                    message.takeProfitPrice = String(object.takeProfitPrice);
                if (object.ensureStopLoss != null)
                    message.ensureStopLoss = object.ensureStopLoss | 0;
                if (object.extraTakerFeeRate != null)
                    message.extraTakerFeeRate = String(object.extraTakerFeeRate);
                return message;
            };

            ContractStopOrder.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.orderId = "";
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.orderId != null && message.hasOwnProperty("orderId"))
                    object.orderId = message.orderId;
                if (message.lossTrend != null && message.hasOwnProperty("lossTrend")) {
                    object.lossTrend = message.lossTrend;
                    if (options.oneofs)
                        object._lossTrend = "lossTrend";
                }
                if (message.profitTrend != null && message.hasOwnProperty("profitTrend")) {
                    object.profitTrend = message.profitTrend;
                    if (options.oneofs)
                        object._profitTrend = "profitTrend";
                }
                if (message.stopLossPrice != null && message.hasOwnProperty("stopLossPrice")) {
                    object.stopLossPrice = message.stopLossPrice;
                    if (options.oneofs)
                        object._stopLossPrice = "stopLossPrice";
                }
                if (message.takeProfitPrice != null && message.hasOwnProperty("takeProfitPrice")) {
                    object.takeProfitPrice = message.takeProfitPrice;
                    if (options.oneofs)
                        object._takeProfitPrice = "takeProfitPrice";
                }
                if (message.ensureStopLoss != null && message.hasOwnProperty("ensureStopLoss")) {
                    object.ensureStopLoss = message.ensureStopLoss;
                    if (options.oneofs)
                        object._ensureStopLoss = "ensureStopLoss";
                }
                if (message.extraTakerFeeRate != null && message.hasOwnProperty("extraTakerFeeRate")) {
                    object.extraTakerFeeRate = message.extraTakerFeeRate;
                    if (options.oneofs)
                        object._extraTakerFeeRate = "extraTakerFeeRate";
                }
                return object;
            };

            ContractStopOrder.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return ContractStopOrder;
        })();

        contract.ContractStopPlanOrder = (function() {

            function ContractStopPlanOrder(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            ContractStopPlanOrder.prototype.id = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            ContractStopPlanOrder.prototype.orderId = "";
            ContractStopPlanOrder.prototype.symbol = "";
            ContractStopPlanOrder.prototype.positionId = null;
            ContractStopPlanOrder.prototype.lossTrend = null;
            ContractStopPlanOrder.prototype.profitTrend = null;
            ContractStopPlanOrder.prototype.stopLossPrice = null;
            ContractStopPlanOrder.prototype.takeProfitPrice = null;
            ContractStopPlanOrder.prototype.state = 0;
            ContractStopPlanOrder.prototype.triggerSide = 0;
            ContractStopPlanOrder.prototype.positionType = 0;
            ContractStopPlanOrder.prototype.vol = null;
            ContractStopPlanOrder.prototype.realityVol = null;
            ContractStopPlanOrder.prototype.placeOrderId = null;
            ContractStopPlanOrder.prototype.errorCode = null;
            ContractStopPlanOrder.prototype.version = null;
            ContractStopPlanOrder.prototype.isFinished = null;
            ContractStopPlanOrder.prototype.profitLossVolType = null;
            ContractStopPlanOrder.prototype.takeProfitVol = null;
            ContractStopPlanOrder.prototype.stopLossVol = null;
            ContractStopPlanOrder.prototype.createTime = null;
            ContractStopPlanOrder.prototype.updateTime = null;
            ContractStopPlanOrder.prototype.volType = null;
            ContractStopPlanOrder.prototype.takeProfitReverse = null;
            ContractStopPlanOrder.prototype.stopLossReverse = null;
            ContractStopPlanOrder.prototype.closeTryTimes = null;
            ContractStopPlanOrder.prototype.reverseTryTimes = null;
            ContractStopPlanOrder.prototype.reverseErrorCode = null;
            ContractStopPlanOrder.prototype.stopLossType = null;
            ContractStopPlanOrder.prototype.stopLossOrderPrice = null;
            ContractStopPlanOrder.prototype.ensureStopLoss = null;
            ContractStopPlanOrder.prototype.extraTakerFeeRate = null;

            var $oneOfFields;

            Object.defineProperty(ContractStopPlanOrder.prototype, "_positionId", {
                get: $util.oneOfGetter($oneOfFields = ["positionId"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_lossTrend", {
                get: $util.oneOfGetter($oneOfFields = ["lossTrend"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_profitTrend", {
                get: $util.oneOfGetter($oneOfFields = ["profitTrend"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_stopLossPrice", {
                get: $util.oneOfGetter($oneOfFields = ["stopLossPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_takeProfitPrice", {
                get: $util.oneOfGetter($oneOfFields = ["takeProfitPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_vol", {
                get: $util.oneOfGetter($oneOfFields = ["vol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_realityVol", {
                get: $util.oneOfGetter($oneOfFields = ["realityVol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_placeOrderId", {
                get: $util.oneOfGetter($oneOfFields = ["placeOrderId"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_errorCode", {
                get: $util.oneOfGetter($oneOfFields = ["errorCode"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_version", {
                get: $util.oneOfGetter($oneOfFields = ["version"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_isFinished", {
                get: $util.oneOfGetter($oneOfFields = ["isFinished"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_profitLossVolType", {
                get: $util.oneOfGetter($oneOfFields = ["profitLossVolType"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_takeProfitVol", {
                get: $util.oneOfGetter($oneOfFields = ["takeProfitVol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_stopLossVol", {
                get: $util.oneOfGetter($oneOfFields = ["stopLossVol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_createTime", {
                get: $util.oneOfGetter($oneOfFields = ["createTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_updateTime", {
                get: $util.oneOfGetter($oneOfFields = ["updateTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_volType", {
                get: $util.oneOfGetter($oneOfFields = ["volType"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_takeProfitReverse", {
                get: $util.oneOfGetter($oneOfFields = ["takeProfitReverse"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_stopLossReverse", {
                get: $util.oneOfGetter($oneOfFields = ["stopLossReverse"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_closeTryTimes", {
                get: $util.oneOfGetter($oneOfFields = ["closeTryTimes"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_reverseTryTimes", {
                get: $util.oneOfGetter($oneOfFields = ["reverseTryTimes"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_reverseErrorCode", {
                get: $util.oneOfGetter($oneOfFields = ["reverseErrorCode"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_stopLossType", {
                get: $util.oneOfGetter($oneOfFields = ["stopLossType"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_stopLossOrderPrice", {
                get: $util.oneOfGetter($oneOfFields = ["stopLossOrderPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_ensureStopLoss", {
                get: $util.oneOfGetter($oneOfFields = ["ensureStopLoss"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractStopPlanOrder.prototype, "_extraTakerFeeRate", {
                get: $util.oneOfGetter($oneOfFields = ["extraTakerFeeRate"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            ContractStopPlanOrder.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.ContractStopPlanOrder();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.id = reader.int64();
                            break;
                        }
                    case 2: {
                            message.orderId = reader.string();
                            break;
                        }
                    case 3: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 4: {
                            message.positionId = reader.string();
                            break;
                        }
                    case 5: {
                            message.lossTrend = reader.int32();
                            break;
                        }
                    case 6: {
                            message.profitTrend = reader.int32();
                            break;
                        }
                    case 7: {
                            message.stopLossPrice = reader.string();
                            break;
                        }
                    case 8: {
                            message.takeProfitPrice = reader.string();
                            break;
                        }
                    case 9: {
                            message.state = reader.int32();
                            break;
                        }
                    case 10: {
                            message.triggerSide = reader.int32();
                            break;
                        }
                    case 11: {
                            message.positionType = reader.int32();
                            break;
                        }
                    case 12: {
                            message.vol = reader.string();
                            break;
                        }
                    case 13: {
                            message.realityVol = reader.string();
                            break;
                        }
                    case 14: {
                            message.placeOrderId = reader.string();
                            break;
                        }
                    case 15: {
                            message.errorCode = reader.int32();
                            break;
                        }
                    case 16: {
                            message.version = reader.int32();
                            break;
                        }
                    case 17: {
                            message.isFinished = reader.int32();
                            break;
                        }
                    case 18: {
                            message.profitLossVolType = reader.string();
                            break;
                        }
                    case 19: {
                            message.takeProfitVol = reader.string();
                            break;
                        }
                    case 20: {
                            message.stopLossVol = reader.string();
                            break;
                        }
                    case 21: {
                            message.createTime = reader.int64();
                            break;
                        }
                    case 22: {
                            message.updateTime = reader.int64();
                            break;
                        }
                    case 23: {
                            message.volType = reader.int32();
                            break;
                        }
                    case 24: {
                            message.takeProfitReverse = reader.int32();
                            break;
                        }
                    case 25: {
                            message.stopLossReverse = reader.int32();
                            break;
                        }
                    case 26: {
                            message.closeTryTimes = reader.int32();
                            break;
                        }
                    case 27: {
                            message.reverseTryTimes = reader.int32();
                            break;
                        }
                    case 28: {
                            message.reverseErrorCode = reader.int32();
                            break;
                        }
                    case 29: {
                            message.stopLossType = reader.int32();
                            break;
                        }
                    case 30: {
                            message.stopLossOrderPrice = reader.string();
                            break;
                        }
                    case 31: {
                            message.ensureStopLoss = reader.int32();
                            break;
                        }
                    case 32: {
                            message.extraTakerFeeRate = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            ContractStopPlanOrder.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.ContractStopPlanOrder)
                    return object;
                var message = new $root.bydfi.contract.ContractStopPlanOrder();
                if (object.id != null)
                    if ($util.Long)
                        (message.id = $util.Long.fromValue(object.id)).unsigned = false;
                    else if (typeof object.id === "string")
                        message.id = parseInt(object.id, 10);
                    else if (typeof object.id === "number")
                        message.id = object.id;
                    else if (typeof object.id === "object")
                        message.id = new $util.LongBits(object.id.low >>> 0, object.id.high >>> 0).toNumber();
                if (object.orderId != null)
                    message.orderId = String(object.orderId);
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.positionId != null)
                    message.positionId = String(object.positionId);
                if (object.lossTrend != null)
                    message.lossTrend = object.lossTrend | 0;
                if (object.profitTrend != null)
                    message.profitTrend = object.profitTrend | 0;
                if (object.stopLossPrice != null)
                    message.stopLossPrice = String(object.stopLossPrice);
                if (object.takeProfitPrice != null)
                    message.takeProfitPrice = String(object.takeProfitPrice);
                if (object.state != null)
                    message.state = object.state | 0;
                if (object.triggerSide != null)
                    message.triggerSide = object.triggerSide | 0;
                if (object.positionType != null)
                    message.positionType = object.positionType | 0;
                if (object.vol != null)
                    message.vol = String(object.vol);
                if (object.realityVol != null)
                    message.realityVol = String(object.realityVol);
                if (object.placeOrderId != null)
                    message.placeOrderId = String(object.placeOrderId);
                if (object.errorCode != null)
                    message.errorCode = object.errorCode | 0;
                if (object.version != null)
                    message.version = object.version | 0;
                if (object.isFinished != null)
                    message.isFinished = object.isFinished | 0;
                if (object.profitLossVolType != null)
                    message.profitLossVolType = String(object.profitLossVolType);
                if (object.takeProfitVol != null)
                    message.takeProfitVol = String(object.takeProfitVol);
                if (object.stopLossVol != null)
                    message.stopLossVol = String(object.stopLossVol);
                if (object.createTime != null)
                    if ($util.Long)
                        (message.createTime = $util.Long.fromValue(object.createTime)).unsigned = false;
                    else if (typeof object.createTime === "string")
                        message.createTime = parseInt(object.createTime, 10);
                    else if (typeof object.createTime === "number")
                        message.createTime = object.createTime;
                    else if (typeof object.createTime === "object")
                        message.createTime = new $util.LongBits(object.createTime.low >>> 0, object.createTime.high >>> 0).toNumber();
                if (object.updateTime != null)
                    if ($util.Long)
                        (message.updateTime = $util.Long.fromValue(object.updateTime)).unsigned = false;
                    else if (typeof object.updateTime === "string")
                        message.updateTime = parseInt(object.updateTime, 10);
                    else if (typeof object.updateTime === "number")
                        message.updateTime = object.updateTime;
                    else if (typeof object.updateTime === "object")
                        message.updateTime = new $util.LongBits(object.updateTime.low >>> 0, object.updateTime.high >>> 0).toNumber();
                if (object.volType != null)
                    message.volType = object.volType | 0;
                if (object.takeProfitReverse != null)
                    message.takeProfitReverse = object.takeProfitReverse | 0;
                if (object.stopLossReverse != null)
                    message.stopLossReverse = object.stopLossReverse | 0;
                if (object.closeTryTimes != null)
                    message.closeTryTimes = object.closeTryTimes | 0;
                if (object.reverseTryTimes != null)
                    message.reverseTryTimes = object.reverseTryTimes | 0;
                if (object.reverseErrorCode != null)
                    message.reverseErrorCode = object.reverseErrorCode | 0;
                if (object.stopLossType != null)
                    message.stopLossType = object.stopLossType | 0;
                if (object.stopLossOrderPrice != null)
                    message.stopLossOrderPrice = String(object.stopLossOrderPrice);
                if (object.ensureStopLoss != null)
                    message.ensureStopLoss = object.ensureStopLoss | 0;
                if (object.extraTakerFeeRate != null)
                    message.extraTakerFeeRate = String(object.extraTakerFeeRate);
                return message;
            };

            ContractStopPlanOrder.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.id = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.id = options.longs === String ? "0" : 0;
                    object.orderId = "";
                    object.symbol = "";
                    object.state = 0;
                    object.triggerSide = 0;
                    object.positionType = 0;
                }
                if (message.id != null && message.hasOwnProperty("id"))
                    if (typeof message.id === "number")
                        object.id = options.longs === String ? String(message.id) : message.id;
                    else
                        object.id = options.longs === String ? $util.Long.prototype.toString.call(message.id) : options.longs === Number ? new $util.LongBits(message.id.low >>> 0, message.id.high >>> 0).toNumber() : message.id;
                if (message.orderId != null && message.hasOwnProperty("orderId"))
                    object.orderId = message.orderId;
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.positionId != null && message.hasOwnProperty("positionId")) {
                    object.positionId = message.positionId;
                    if (options.oneofs)
                        object._positionId = "positionId";
                }
                if (message.lossTrend != null && message.hasOwnProperty("lossTrend")) {
                    object.lossTrend = message.lossTrend;
                    if (options.oneofs)
                        object._lossTrend = "lossTrend";
                }
                if (message.profitTrend != null && message.hasOwnProperty("profitTrend")) {
                    object.profitTrend = message.profitTrend;
                    if (options.oneofs)
                        object._profitTrend = "profitTrend";
                }
                if (message.stopLossPrice != null && message.hasOwnProperty("stopLossPrice")) {
                    object.stopLossPrice = message.stopLossPrice;
                    if (options.oneofs)
                        object._stopLossPrice = "stopLossPrice";
                }
                if (message.takeProfitPrice != null && message.hasOwnProperty("takeProfitPrice")) {
                    object.takeProfitPrice = message.takeProfitPrice;
                    if (options.oneofs)
                        object._takeProfitPrice = "takeProfitPrice";
                }
                if (message.state != null && message.hasOwnProperty("state"))
                    object.state = message.state;
                if (message.triggerSide != null && message.hasOwnProperty("triggerSide"))
                    object.triggerSide = message.triggerSide;
                if (message.positionType != null && message.hasOwnProperty("positionType"))
                    object.positionType = message.positionType;
                if (message.vol != null && message.hasOwnProperty("vol")) {
                    object.vol = message.vol;
                    if (options.oneofs)
                        object._vol = "vol";
                }
                if (message.realityVol != null && message.hasOwnProperty("realityVol")) {
                    object.realityVol = message.realityVol;
                    if (options.oneofs)
                        object._realityVol = "realityVol";
                }
                if (message.placeOrderId != null && message.hasOwnProperty("placeOrderId")) {
                    object.placeOrderId = message.placeOrderId;
                    if (options.oneofs)
                        object._placeOrderId = "placeOrderId";
                }
                if (message.errorCode != null && message.hasOwnProperty("errorCode")) {
                    object.errorCode = message.errorCode;
                    if (options.oneofs)
                        object._errorCode = "errorCode";
                }
                if (message.version != null && message.hasOwnProperty("version")) {
                    object.version = message.version;
                    if (options.oneofs)
                        object._version = "version";
                }
                if (message.isFinished != null && message.hasOwnProperty("isFinished")) {
                    object.isFinished = message.isFinished;
                    if (options.oneofs)
                        object._isFinished = "isFinished";
                }
                if (message.profitLossVolType != null && message.hasOwnProperty("profitLossVolType")) {
                    object.profitLossVolType = message.profitLossVolType;
                    if (options.oneofs)
                        object._profitLossVolType = "profitLossVolType";
                }
                if (message.takeProfitVol != null && message.hasOwnProperty("takeProfitVol")) {
                    object.takeProfitVol = message.takeProfitVol;
                    if (options.oneofs)
                        object._takeProfitVol = "takeProfitVol";
                }
                if (message.stopLossVol != null && message.hasOwnProperty("stopLossVol")) {
                    object.stopLossVol = message.stopLossVol;
                    if (options.oneofs)
                        object._stopLossVol = "stopLossVol";
                }
                if (message.createTime != null && message.hasOwnProperty("createTime")) {
                    if (typeof message.createTime === "number")
                        object.createTime = options.longs === String ? String(message.createTime) : message.createTime;
                    else
                        object.createTime = options.longs === String ? $util.Long.prototype.toString.call(message.createTime) : options.longs === Number ? new $util.LongBits(message.createTime.low >>> 0, message.createTime.high >>> 0).toNumber() : message.createTime;
                    if (options.oneofs)
                        object._createTime = "createTime";
                }
                if (message.updateTime != null && message.hasOwnProperty("updateTime")) {
                    if (typeof message.updateTime === "number")
                        object.updateTime = options.longs === String ? String(message.updateTime) : message.updateTime;
                    else
                        object.updateTime = options.longs === String ? $util.Long.prototype.toString.call(message.updateTime) : options.longs === Number ? new $util.LongBits(message.updateTime.low >>> 0, message.updateTime.high >>> 0).toNumber() : message.updateTime;
                    if (options.oneofs)
                        object._updateTime = "updateTime";
                }
                if (message.volType != null && message.hasOwnProperty("volType")) {
                    object.volType = message.volType;
                    if (options.oneofs)
                        object._volType = "volType";
                }
                if (message.takeProfitReverse != null && message.hasOwnProperty("takeProfitReverse")) {
                    object.takeProfitReverse = message.takeProfitReverse;
                    if (options.oneofs)
                        object._takeProfitReverse = "takeProfitReverse";
                }
                if (message.stopLossReverse != null && message.hasOwnProperty("stopLossReverse")) {
                    object.stopLossReverse = message.stopLossReverse;
                    if (options.oneofs)
                        object._stopLossReverse = "stopLossReverse";
                }
                if (message.closeTryTimes != null && message.hasOwnProperty("closeTryTimes")) {
                    object.closeTryTimes = message.closeTryTimes;
                    if (options.oneofs)
                        object._closeTryTimes = "closeTryTimes";
                }
                if (message.reverseTryTimes != null && message.hasOwnProperty("reverseTryTimes")) {
                    object.reverseTryTimes = message.reverseTryTimes;
                    if (options.oneofs)
                        object._reverseTryTimes = "reverseTryTimes";
                }
                if (message.reverseErrorCode != null && message.hasOwnProperty("reverseErrorCode")) {
                    object.reverseErrorCode = message.reverseErrorCode;
                    if (options.oneofs)
                        object._reverseErrorCode = "reverseErrorCode";
                }
                if (message.stopLossType != null && message.hasOwnProperty("stopLossType")) {
                    object.stopLossType = message.stopLossType;
                    if (options.oneofs)
                        object._stopLossType = "stopLossType";
                }
                if (message.stopLossOrderPrice != null && message.hasOwnProperty("stopLossOrderPrice")) {
                    object.stopLossOrderPrice = message.stopLossOrderPrice;
                    if (options.oneofs)
                        object._stopLossOrderPrice = "stopLossOrderPrice";
                }
                if (message.ensureStopLoss != null && message.hasOwnProperty("ensureStopLoss")) {
                    object.ensureStopLoss = message.ensureStopLoss;
                    if (options.oneofs)
                        object._ensureStopLoss = "ensureStopLoss";
                }
                if (message.extraTakerFeeRate != null && message.hasOwnProperty("extraTakerFeeRate")) {
                    object.extraTakerFeeRate = message.extraTakerFeeRate;
                    if (options.oneofs)
                        object._extraTakerFeeRate = "extraTakerFeeRate";
                }
                return object;
            };

            ContractStopPlanOrder.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return ContractStopPlanOrder;
        })();

        contract.ContractTrackOrder = (function() {

            function ContractTrackOrder(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            ContractTrackOrder.prototype.id = "";
            ContractTrackOrder.prototype.symbol = "";
            ContractTrackOrder.prototype.leverage = null;
            ContractTrackOrder.prototype.side = 0;
            ContractTrackOrder.prototype.vol = null;
            ContractTrackOrder.prototype.openType = null;
            ContractTrackOrder.prototype.trend = 0;
            ContractTrackOrder.prototype.activePrice = null;
            ContractTrackOrder.prototype.markPrice = null;
            ContractTrackOrder.prototype.backType = 0;
            ContractTrackOrder.prototype.backValue = null;
            ContractTrackOrder.prototype.triggerPrice = null;
            ContractTrackOrder.prototype.triggerType = 0;
            ContractTrackOrder.prototype.orderId = null;
            ContractTrackOrder.prototype.errorCode = null;
            ContractTrackOrder.prototype.state = 0;
            ContractTrackOrder.prototype.createTime = null;
            ContractTrackOrder.prototype.updateTime = null;
            ContractTrackOrder.prototype.positionMode = null;
            ContractTrackOrder.prototype.reduceOnly = false;

            var $oneOfFields;

            Object.defineProperty(ContractTrackOrder.prototype, "_leverage", {
                get: $util.oneOfGetter($oneOfFields = ["leverage"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractTrackOrder.prototype, "_vol", {
                get: $util.oneOfGetter($oneOfFields = ["vol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractTrackOrder.prototype, "_openType", {
                get: $util.oneOfGetter($oneOfFields = ["openType"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractTrackOrder.prototype, "_activePrice", {
                get: $util.oneOfGetter($oneOfFields = ["activePrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractTrackOrder.prototype, "_markPrice", {
                get: $util.oneOfGetter($oneOfFields = ["markPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractTrackOrder.prototype, "_backValue", {
                get: $util.oneOfGetter($oneOfFields = ["backValue"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractTrackOrder.prototype, "_triggerPrice", {
                get: $util.oneOfGetter($oneOfFields = ["triggerPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractTrackOrder.prototype, "_orderId", {
                get: $util.oneOfGetter($oneOfFields = ["orderId"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractTrackOrder.prototype, "_errorCode", {
                get: $util.oneOfGetter($oneOfFields = ["errorCode"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractTrackOrder.prototype, "_createTime", {
                get: $util.oneOfGetter($oneOfFields = ["createTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractTrackOrder.prototype, "_updateTime", {
                get: $util.oneOfGetter($oneOfFields = ["updateTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractTrackOrder.prototype, "_positionMode", {
                get: $util.oneOfGetter($oneOfFields = ["positionMode"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            ContractTrackOrder.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.ContractTrackOrder();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.id = reader.string();
                            break;
                        }
                    case 2: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 3: {
                            message.leverage = reader.int32();
                            break;
                        }
                    case 4: {
                            message.side = reader.int32();
                            break;
                        }
                    case 5: {
                            message.vol = reader.string();
                            break;
                        }
                    case 6: {
                            message.openType = reader.int32();
                            break;
                        }
                    case 7: {
                            message.trend = reader.int32();
                            break;
                        }
                    case 8: {
                            message.activePrice = reader.string();
                            break;
                        }
                    case 9: {
                            message.markPrice = reader.string();
                            break;
                        }
                    case 10: {
                            message.backType = reader.int32();
                            break;
                        }
                    case 11: {
                            message.backValue = reader.string();
                            break;
                        }
                    case 12: {
                            message.triggerPrice = reader.string();
                            break;
                        }
                    case 13: {
                            message.triggerType = reader.int32();
                            break;
                        }
                    case 14: {
                            message.orderId = reader.int64();
                            break;
                        }
                    case 15: {
                            message.errorCode = reader.int32();
                            break;
                        }
                    case 16: {
                            message.state = reader.int32();
                            break;
                        }
                    case 17: {
                            message.createTime = reader.int64();
                            break;
                        }
                    case 18: {
                            message.updateTime = reader.int64();
                            break;
                        }
                    case 19: {
                            message.positionMode = reader.int32();
                            break;
                        }
                    case 20: {
                            message.reduceOnly = reader.bool();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            ContractTrackOrder.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.ContractTrackOrder)
                    return object;
                var message = new $root.bydfi.contract.ContractTrackOrder();
                if (object.id != null)
                    message.id = String(object.id);
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.leverage != null)
                    message.leverage = object.leverage | 0;
                if (object.side != null)
                    message.side = object.side | 0;
                if (object.vol != null)
                    message.vol = String(object.vol);
                if (object.openType != null)
                    message.openType = object.openType | 0;
                if (object.trend != null)
                    message.trend = object.trend | 0;
                if (object.activePrice != null)
                    message.activePrice = String(object.activePrice);
                if (object.markPrice != null)
                    message.markPrice = String(object.markPrice);
                if (object.backType != null)
                    message.backType = object.backType | 0;
                if (object.backValue != null)
                    message.backValue = String(object.backValue);
                if (object.triggerPrice != null)
                    message.triggerPrice = String(object.triggerPrice);
                if (object.triggerType != null)
                    message.triggerType = object.triggerType | 0;
                if (object.orderId != null)
                    if ($util.Long)
                        (message.orderId = $util.Long.fromValue(object.orderId)).unsigned = false;
                    else if (typeof object.orderId === "string")
                        message.orderId = parseInt(object.orderId, 10);
                    else if (typeof object.orderId === "number")
                        message.orderId = object.orderId;
                    else if (typeof object.orderId === "object")
                        message.orderId = new $util.LongBits(object.orderId.low >>> 0, object.orderId.high >>> 0).toNumber();
                if (object.errorCode != null)
                    message.errorCode = object.errorCode | 0;
                if (object.state != null)
                    message.state = object.state | 0;
                if (object.createTime != null)
                    if ($util.Long)
                        (message.createTime = $util.Long.fromValue(object.createTime)).unsigned = false;
                    else if (typeof object.createTime === "string")
                        message.createTime = parseInt(object.createTime, 10);
                    else if (typeof object.createTime === "number")
                        message.createTime = object.createTime;
                    else if (typeof object.createTime === "object")
                        message.createTime = new $util.LongBits(object.createTime.low >>> 0, object.createTime.high >>> 0).toNumber();
                if (object.updateTime != null)
                    if ($util.Long)
                        (message.updateTime = $util.Long.fromValue(object.updateTime)).unsigned = false;
                    else if (typeof object.updateTime === "string")
                        message.updateTime = parseInt(object.updateTime, 10);
                    else if (typeof object.updateTime === "number")
                        message.updateTime = object.updateTime;
                    else if (typeof object.updateTime === "object")
                        message.updateTime = new $util.LongBits(object.updateTime.low >>> 0, object.updateTime.high >>> 0).toNumber();
                if (object.positionMode != null)
                    message.positionMode = object.positionMode | 0;
                if (object.reduceOnly != null)
                    message.reduceOnly = Boolean(object.reduceOnly);
                return message;
            };

            ContractTrackOrder.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.id = "";
                    object.symbol = "";
                    object.side = 0;
                    object.trend = 0;
                    object.backType = 0;
                    object.triggerType = 0;
                    object.state = 0;
                    object.reduceOnly = false;
                }
                if (message.id != null && message.hasOwnProperty("id"))
                    object.id = message.id;
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.leverage != null && message.hasOwnProperty("leverage")) {
                    object.leverage = message.leverage;
                    if (options.oneofs)
                        object._leverage = "leverage";
                }
                if (message.side != null && message.hasOwnProperty("side"))
                    object.side = message.side;
                if (message.vol != null && message.hasOwnProperty("vol")) {
                    object.vol = message.vol;
                    if (options.oneofs)
                        object._vol = "vol";
                }
                if (message.openType != null && message.hasOwnProperty("openType")) {
                    object.openType = message.openType;
                    if (options.oneofs)
                        object._openType = "openType";
                }
                if (message.trend != null && message.hasOwnProperty("trend"))
                    object.trend = message.trend;
                if (message.activePrice != null && message.hasOwnProperty("activePrice")) {
                    object.activePrice = message.activePrice;
                    if (options.oneofs)
                        object._activePrice = "activePrice";
                }
                if (message.markPrice != null && message.hasOwnProperty("markPrice")) {
                    object.markPrice = message.markPrice;
                    if (options.oneofs)
                        object._markPrice = "markPrice";
                }
                if (message.backType != null && message.hasOwnProperty("backType"))
                    object.backType = message.backType;
                if (message.backValue != null && message.hasOwnProperty("backValue")) {
                    object.backValue = message.backValue;
                    if (options.oneofs)
                        object._backValue = "backValue";
                }
                if (message.triggerPrice != null && message.hasOwnProperty("triggerPrice")) {
                    object.triggerPrice = message.triggerPrice;
                    if (options.oneofs)
                        object._triggerPrice = "triggerPrice";
                }
                if (message.triggerType != null && message.hasOwnProperty("triggerType"))
                    object.triggerType = message.triggerType;
                if (message.orderId != null && message.hasOwnProperty("orderId")) {
                    if (typeof message.orderId === "number")
                        object.orderId = options.longs === String ? String(message.orderId) : message.orderId;
                    else
                        object.orderId = options.longs === String ? $util.Long.prototype.toString.call(message.orderId) : options.longs === Number ? new $util.LongBits(message.orderId.low >>> 0, message.orderId.high >>> 0).toNumber() : message.orderId;
                    if (options.oneofs)
                        object._orderId = "orderId";
                }
                if (message.errorCode != null && message.hasOwnProperty("errorCode")) {
                    object.errorCode = message.errorCode;
                    if (options.oneofs)
                        object._errorCode = "errorCode";
                }
                if (message.state != null && message.hasOwnProperty("state"))
                    object.state = message.state;
                if (message.createTime != null && message.hasOwnProperty("createTime")) {
                    if (typeof message.createTime === "number")
                        object.createTime = options.longs === String ? String(message.createTime) : message.createTime;
                    else
                        object.createTime = options.longs === String ? $util.Long.prototype.toString.call(message.createTime) : options.longs === Number ? new $util.LongBits(message.createTime.low >>> 0, message.createTime.high >>> 0).toNumber() : message.createTime;
                    if (options.oneofs)
                        object._createTime = "createTime";
                }
                if (message.updateTime != null && message.hasOwnProperty("updateTime")) {
                    if (typeof message.updateTime === "number")
                        object.updateTime = options.longs === String ? String(message.updateTime) : message.updateTime;
                    else
                        object.updateTime = options.longs === String ? $util.Long.prototype.toString.call(message.updateTime) : options.longs === Number ? new $util.LongBits(message.updateTime.low >>> 0, message.updateTime.high >>> 0).toNumber() : message.updateTime;
                    if (options.oneofs)
                        object._updateTime = "updateTime";
                }
                if (message.positionMode != null && message.hasOwnProperty("positionMode")) {
                    object.positionMode = message.positionMode;
                    if (options.oneofs)
                        object._positionMode = "positionMode";
                }
                if (message.reduceOnly != null && message.hasOwnProperty("reduceOnly"))
                    object.reduceOnly = message.reduceOnly;
                return object;
            };

            ContractTrackOrder.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return ContractTrackOrder;
        })();

        contract.ContractUserRiskLimit = (function() {

            function ContractUserRiskLimit(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            ContractUserRiskLimit.prototype.level = null;
            ContractUserRiskLimit.prototype.maxVol = null;
            ContractUserRiskLimit.prototype.mmr = null;
            ContractUserRiskLimit.prototype.imr = null;
            ContractUserRiskLimit.prototype.maxLeverage = null;
            ContractUserRiskLimit.prototype.symbol = "";
            ContractUserRiskLimit.prototype.positionType = 0;
            ContractUserRiskLimit.prototype.riskSource = 0;
            ContractUserRiskLimit.prototype.leverage = null;
            ContractUserRiskLimit.prototype.openType = 0;
            ContractUserRiskLimit.prototype.limitBySys = null;
            ContractUserRiskLimit.prototype.maxVolView = null;

            var $oneOfFields;

            Object.defineProperty(ContractUserRiskLimit.prototype, "_level", {
                get: $util.oneOfGetter($oneOfFields = ["level"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractUserRiskLimit.prototype, "_maxVol", {
                get: $util.oneOfGetter($oneOfFields = ["maxVol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractUserRiskLimit.prototype, "_mmr", {
                get: $util.oneOfGetter($oneOfFields = ["mmr"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractUserRiskLimit.prototype, "_imr", {
                get: $util.oneOfGetter($oneOfFields = ["imr"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractUserRiskLimit.prototype, "_maxLeverage", {
                get: $util.oneOfGetter($oneOfFields = ["maxLeverage"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractUserRiskLimit.prototype, "_leverage", {
                get: $util.oneOfGetter($oneOfFields = ["leverage"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractUserRiskLimit.prototype, "_limitBySys", {
                get: $util.oneOfGetter($oneOfFields = ["limitBySys"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(ContractUserRiskLimit.prototype, "_maxVolView", {
                get: $util.oneOfGetter($oneOfFields = ["maxVolView"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            ContractUserRiskLimit.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.ContractUserRiskLimit();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.level = reader.int32();
                            break;
                        }
                    case 2: {
                            message.maxVol = reader.string();
                            break;
                        }
                    case 3: {
                            message.mmr = reader.string();
                            break;
                        }
                    case 4: {
                            message.imr = reader.string();
                            break;
                        }
                    case 5: {
                            message.maxLeverage = reader.int32();
                            break;
                        }
                    case 6: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 7: {
                            message.positionType = reader.int32();
                            break;
                        }
                    case 8: {
                            message.riskSource = reader.int32();
                            break;
                        }
                    case 9: {
                            message.leverage = reader.int32();
                            break;
                        }
                    case 10: {
                            message.openType = reader.int32();
                            break;
                        }
                    case 11: {
                            message.limitBySys = reader.bool();
                            break;
                        }
                    case 12: {
                            message.maxVolView = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            ContractUserRiskLimit.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.ContractUserRiskLimit)
                    return object;
                var message = new $root.bydfi.contract.ContractUserRiskLimit();
                if (object.level != null)
                    message.level = object.level | 0;
                if (object.maxVol != null)
                    message.maxVol = String(object.maxVol);
                if (object.mmr != null)
                    message.mmr = String(object.mmr);
                if (object.imr != null)
                    message.imr = String(object.imr);
                if (object.maxLeverage != null)
                    message.maxLeverage = object.maxLeverage | 0;
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.positionType != null)
                    message.positionType = object.positionType | 0;
                if (object.riskSource != null)
                    message.riskSource = object.riskSource | 0;
                if (object.leverage != null)
                    message.leverage = object.leverage | 0;
                if (object.openType != null)
                    message.openType = object.openType | 0;
                if (object.limitBySys != null)
                    message.limitBySys = Boolean(object.limitBySys);
                if (object.maxVolView != null)
                    message.maxVolView = String(object.maxVolView);
                return message;
            };

            ContractUserRiskLimit.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.positionType = 0;
                    object.riskSource = 0;
                    object.openType = 0;
                }
                if (message.level != null && message.hasOwnProperty("level")) {
                    object.level = message.level;
                    if (options.oneofs)
                        object._level = "level";
                }
                if (message.maxVol != null && message.hasOwnProperty("maxVol")) {
                    object.maxVol = message.maxVol;
                    if (options.oneofs)
                        object._maxVol = "maxVol";
                }
                if (message.mmr != null && message.hasOwnProperty("mmr")) {
                    object.mmr = message.mmr;
                    if (options.oneofs)
                        object._mmr = "mmr";
                }
                if (message.imr != null && message.hasOwnProperty("imr")) {
                    object.imr = message.imr;
                    if (options.oneofs)
                        object._imr = "imr";
                }
                if (message.maxLeverage != null && message.hasOwnProperty("maxLeverage")) {
                    object.maxLeverage = message.maxLeverage;
                    if (options.oneofs)
                        object._maxLeverage = "maxLeverage";
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.positionType != null && message.hasOwnProperty("positionType"))
                    object.positionType = message.positionType;
                if (message.riskSource != null && message.hasOwnProperty("riskSource"))
                    object.riskSource = message.riskSource;
                if (message.leverage != null && message.hasOwnProperty("leverage")) {
                    object.leverage = message.leverage;
                    if (options.oneofs)
                        object._leverage = "leverage";
                }
                if (message.openType != null && message.hasOwnProperty("openType"))
                    object.openType = message.openType;
                if (message.limitBySys != null && message.hasOwnProperty("limitBySys")) {
                    object.limitBySys = message.limitBySys;
                    if (options.oneofs)
                        object._limitBySys = "limitBySys";
                }
                if (message.maxVolView != null && message.hasOwnProperty("maxVolView")) {
                    object.maxVolView = message.maxVolView;
                    if (options.oneofs)
                        object._maxVolView = "maxVolView";
                }
                return object;
            };

            ContractUserRiskLimit.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return ContractUserRiskLimit;
        })();

        contract.ContractWrapper = (function() {

            function ContractWrapper(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            ContractWrapper.prototype.symbol = "";
            ContractWrapper.prototype.channel = "";
            ContractWrapper.prototype.ts = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            ContractWrapper.prototype.orderChange = null;
            ContractWrapper.prototype.assetChange = null;
            ContractWrapper.prototype.bonusNotify = null;
            ContractWrapper.prototype.leverageMode = null;
            ContractWrapper.prototype.notifyGeneric = null;
            ContractWrapper.prototype.liquidateRiskChange = null;
            ContractWrapper.prototype.marketOrderDeal = null;
            ContractWrapper.prototype.orderDealDetail = null;
            ContractWrapper.prototype.contractPlanOrder = null;
            ContractWrapper.prototype.positionModeResult = null;
            ContractWrapper.prototype.positionChange = null;
            ContractWrapper.prototype.positionReverseChange = null;
            ContractWrapper.prototype.userPreference = null;
            ContractWrapper.prototype.contractStopOrder = null;
            ContractWrapper.prototype.contractUserRiskLimit = null;
            ContractWrapper.prototype.contractStopPlanOrder = null;
            ContractWrapper.prototype.contractTrackOrder = null;
            ContractWrapper.prototype.orderChase = null;
            ContractWrapper.prototype.eventContractPositionChange = null;
            ContractWrapper.prototype.gridAssetTransferResult = null;
            ContractWrapper.prototype.gridContractRobot = null;
            ContractWrapper.prototype.ucenterFaceAuthNotify = null;
            ContractWrapper.prototype.openMultiAssetsResult = null;
            ContractWrapper.prototype.contractBlackWhite = null;
            ContractWrapper.prototype.userTradeDeposit = null;
            ContractWrapper.prototype.mdayPush = null;
            ContractWrapper.prototype.chaseLimitOrderNotify = null;
            ContractWrapper.prototype.spotEarnAssetAddMargin = null;
            ContractWrapper.prototype.spotEarnAssetCreateOrder = null;
            ContractWrapper.prototype.coupon = null;
            ContractWrapper.prototype.eighthAnniversaryPush = null;
            ContractWrapper.prototype.indexPrice = null;
            ContractWrapper.prototype.commonConfig = null;
            ContractWrapper.prototype.contractExtra = null;
            ContractWrapper.prototype.contract = null;
            ContractWrapper.prototype.deal = null;
            ContractWrapper.prototype.deals = null;
            ContractWrapper.prototype.eventContract = null;
            ContractWrapper.prototype.gridContract = null;
            ContractWrapper.prototype.gridContractInvestMultiplier = null;
            ContractWrapper.prototype.usStocksContractTradeTimeChange = null;
            ContractWrapper.prototype.marketOrderSetting = null;
            ContractWrapper.prototype.wsKline = null;
            ContractWrapper.prototype.fundingRate = null;
            ContractWrapper.prototype.fairPrice = null;
            ContractWrapper.prototype.depthStepInfo = null;
            ContractWrapper.prototype.depthInfo = null;
            ContractWrapper.prototype.depthMerge = null;
            ContractWrapper.prototype.tickerDetail = null;
            ContractWrapper.prototype.tickerList = null;
            ContractWrapper.prototype.tickList = null;
            ContractWrapper.prototype.tickIncrementList = null;
            ContractWrapper.prototype.allTickOrderBook = null;
            ContractWrapper.prototype.polygonLULD = null;
            ContractWrapper.prototype.polygonQuotes = null;

            var $oneOfFields;

            Object.defineProperty(ContractWrapper.prototype, "data", {
                get: $util.oneOfGetter($oneOfFields = ["orderChange", "assetChange", "bonusNotify", "leverageMode", "notifyGeneric", "liquidateRiskChange", "marketOrderDeal", "orderDealDetail", "contractPlanOrder", "positionModeResult", "positionChange", "positionReverseChange", "userPreference", "contractStopOrder", "contractUserRiskLimit", "contractStopPlanOrder", "contractTrackOrder", "orderChase", "eventContractPositionChange", "gridAssetTransferResult", "gridContractRobot", "ucenterFaceAuthNotify", "openMultiAssetsResult", "contractBlackWhite", "userTradeDeposit", "mdayPush", "chaseLimitOrderNotify", "spotEarnAssetAddMargin", "spotEarnAssetCreateOrder", "coupon", "eighthAnniversaryPush", "indexPrice", "commonConfig", "contractExtra", "contract", "deal", "deals", "eventContract", "gridContract", "gridContractInvestMultiplier", "usStocksContractTradeTimeChange", "marketOrderSetting", "wsKline", "fundingRate", "fairPrice", "depthStepInfo", "depthInfo", "depthMerge", "tickerDetail", "tickerList", "tickList", "tickIncrementList", "allTickOrderBook", "polygonLULD", "polygonQuotes"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            ContractWrapper.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.ContractWrapper();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.channel = reader.string();
                            break;
                        }
                    case 3: {
                            message.ts = reader.int64();
                            break;
                        }
                    case 1001: {
                            message.orderChange = $root.bydfi.contract.OrderChange.decode(reader, reader.uint32());
                            break;
                        }
                    case 1002: {
                            message.assetChange = $root.bydfi.contract.AssetChange.decode(reader, reader.uint32());
                            break;
                        }
                    case 1003: {
                            message.bonusNotify = $root.bydfi.contract.BonusNotify.decode(reader, reader.uint32());
                            break;
                        }
                    case 1004: {
                            message.leverageMode = $root.bydfi.contract.LeverageMode.decode(reader, reader.uint32());
                            break;
                        }
                    case 1005: {
                            message.notifyGeneric = $root.bydfi.contract.NotifyGeneric.decode(reader, reader.uint32());
                            break;
                        }
                    case 1006: {
                            message.liquidateRiskChange = $root.bydfi.contract.LiquidateRiskChange.decode(reader, reader.uint32());
                            break;
                        }
                    case 1007: {
                            message.marketOrderDeal = $root.bydfi.contract.MarketOrderDeal.decode(reader, reader.uint32());
                            break;
                        }
                    case 1008: {
                            message.orderDealDetail = $root.bydfi.contract.OrderDealDetail.decode(reader, reader.uint32());
                            break;
                        }
                    case 1009: {
                            message.contractPlanOrder = $root.bydfi.contract.ContractPlanOrder.decode(reader, reader.uint32());
                            break;
                        }
                    case 1010: {
                            message.positionModeResult = $root.bydfi.contract.PositionModeResult.decode(reader, reader.uint32());
                            break;
                        }
                    case 1011: {
                            message.positionChange = $root.bydfi.contract.PositionChange.decode(reader, reader.uint32());
                            break;
                        }
                    case 1012: {
                            message.positionReverseChange = $root.bydfi.contract.PositionReverseChange.decode(reader, reader.uint32());
                            break;
                        }
                    case 1013: {
                            message.userPreference = $root.bydfi.contract.UserPreference.decode(reader, reader.uint32());
                            break;
                        }
                    case 1014: {
                            message.contractStopOrder = $root.bydfi.contract.ContractStopOrder.decode(reader, reader.uint32());
                            break;
                        }
                    case 1015: {
                            message.contractUserRiskLimit = $root.bydfi.contract.ContractUserRiskLimit.decode(reader, reader.uint32());
                            break;
                        }
                    case 1016: {
                            message.contractStopPlanOrder = $root.bydfi.contract.ContractStopPlanOrder.decode(reader, reader.uint32());
                            break;
                        }
                    case 1017: {
                            message.contractTrackOrder = $root.bydfi.contract.ContractTrackOrder.decode(reader, reader.uint32());
                            break;
                        }
                    case 1018: {
                            message.orderChase = $root.bydfi.contract.OrderChase.decode(reader, reader.uint32());
                            break;
                        }
                    case 1019: {
                            message.eventContractPositionChange = $root.bydfi.contract.EventContractPositionChange.decode(reader, reader.uint32());
                            break;
                        }
                    case 1020: {
                            message.gridAssetTransferResult = $root.bydfi.contract.GridAssetTransferResult.decode(reader, reader.uint32());
                            break;
                        }
                    case 1021: {
                            message.gridContractRobot = $root.bydfi.contract.GridContractRobot.decode(reader, reader.uint32());
                            break;
                        }
                    case 1022: {
                            message.ucenterFaceAuthNotify = $root.bydfi.contract.UcenterFaceAuthNotify.decode(reader, reader.uint32());
                            break;
                        }
                    case 1023: {
                            message.openMultiAssetsResult = $root.bydfi.contract.OpenMultiAssetsResult.decode(reader, reader.uint32());
                            break;
                        }
                    case 1024: {
                            message.contractBlackWhite = $root.bydfi.contract.ContractBlackWhite.decode(reader, reader.uint32());
                            break;
                        }
                    case 1025: {
                            message.userTradeDeposit = $root.bydfi.contract.UserTradeDeposit.decode(reader, reader.uint32());
                            break;
                        }
                    case 1026: {
                            message.mdayPush = $root.bydfi.contract.MdayPush.decode(reader, reader.uint32());
                            break;
                        }
                    case 1027: {
                            message.chaseLimitOrderNotify = $root.bydfi.contract.ChaseLimitOrderNotify.decode(reader, reader.uint32());
                            break;
                        }
                    case 1028: {
                            message.spotEarnAssetAddMargin = $root.bydfi.contract.SpotEarnAssetAddMargin.decode(reader, reader.uint32());
                            break;
                        }
                    case 1029: {
                            message.spotEarnAssetCreateOrder = $root.bydfi.contract.SpotEarnAssetCreateOrder.decode(reader, reader.uint32());
                            break;
                        }
                    case 1030: {
                            message.coupon = $root.bydfi.contract.Coupon.decode(reader, reader.uint32());
                            break;
                        }
                    case 1031: {
                            message.eighthAnniversaryPush = $root.bydfi.contract.EighthAnniversaryPush.decode(reader, reader.uint32());
                            break;
                        }
                    case 2001: {
                            message.indexPrice = $root.bydfi.contract.IndexPrice.decode(reader, reader.uint32());
                            break;
                        }
                    case 2002: {
                            message.commonConfig = $root.bydfi.contract.CommonConfig.decode(reader, reader.uint32());
                            break;
                        }
                    case 2003: {
                            message.contractExtra = $root.bydfi.contract.ContractExtra.decode(reader, reader.uint32());
                            break;
                        }
                    case 2004: {
                            message.contract = $root.bydfi.contract.Contract.decode(reader, reader.uint32());
                            break;
                        }
                    case 2005: {
                            message.deal = $root.bydfi.contract.Deal.decode(reader, reader.uint32());
                            break;
                        }
                    case 2006: {
                            message.deals = $root.bydfi.contract.Deals.decode(reader, reader.uint32());
                            break;
                        }
                    case 2007: {
                            message.eventContract = $root.bydfi.contract.EventContract.decode(reader, reader.uint32());
                            break;
                        }
                    case 2008: {
                            message.gridContract = $root.bydfi.contract.GridContract.decode(reader, reader.uint32());
                            break;
                        }
                    case 2009: {
                            message.gridContractInvestMultiplier = $root.bydfi.contract.GridContractInvestMultiplier.decode(reader, reader.uint32());
                            break;
                        }
                    case 2010: {
                            message.usStocksContractTradeTimeChange = $root.bydfi.contract.UsStocksContractTradeTimeChange.decode(reader, reader.uint32());
                            break;
                        }
                    case 2100: {
                            message.marketOrderSetting = $root.bydfi.contract.MarketOrderSetting.decode(reader, reader.uint32());
                            break;
                        }
                    case 2101: {
                            message.wsKline = $root.bydfi.contract.WsKLine.decode(reader, reader.uint32());
                            break;
                        }
                    case 2102: {
                            message.fundingRate = $root.bydfi.contract.FundingRate.decode(reader, reader.uint32());
                            break;
                        }
                    case 2013: {
                            message.fairPrice = $root.bydfi.contract.FairPrice.decode(reader, reader.uint32());
                            break;
                        }
                    case 2014: {
                            message.depthStepInfo = $root.bydfi.contract.DepthStepInfo.decode(reader, reader.uint32());
                            break;
                        }
                    case 2015: {
                            message.depthInfo = $root.bydfi.contract.DepthInfo.decode(reader, reader.uint32());
                            break;
                        }
                    case 2016: {
                            message.depthMerge = $root.bydfi.contract.DepthMerge.decode(reader, reader.uint32());
                            break;
                        }
                    case 2017: {
                            message.tickerDetail = $root.bydfi.contract.TickerDetail.decode(reader, reader.uint32());
                            break;
                        }
                    case 2018: {
                            message.tickerList = $root.bydfi.contract.TickerList.decode(reader, reader.uint32());
                            break;
                        }
                    case 2019: {
                            message.tickList = $root.bydfi.contract.TickList.decode(reader, reader.uint32());
                            break;
                        }
                    case 2020: {
                            message.tickIncrementList = $root.bydfi.contract.TickIncrementList.decode(reader, reader.uint32());
                            break;
                        }
                    case 2021: {
                            message.allTickOrderBook = $root.bydfi.contract.AllTickOrderBook.decode(reader, reader.uint32());
                            break;
                        }
                    case 2022: {
                            message.polygonLULD = $root.bydfi.contract.PolygonLULD.decode(reader, reader.uint32());
                            break;
                        }
                    case 2023: {
                            message.polygonQuotes = $root.bydfi.contract.PolygonQuotes.decode(reader, reader.uint32());
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            ContractWrapper.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.ContractWrapper)
                    return object;
                var message = new $root.bydfi.contract.ContractWrapper();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.channel != null)
                    message.channel = String(object.channel);
                if (object.ts != null)
                    if ($util.Long)
                        (message.ts = $util.Long.fromValue(object.ts)).unsigned = false;
                    else if (typeof object.ts === "string")
                        message.ts = parseInt(object.ts, 10);
                    else if (typeof object.ts === "number")
                        message.ts = object.ts;
                    else if (typeof object.ts === "object")
                        message.ts = new $util.LongBits(object.ts.low >>> 0, object.ts.high >>> 0).toNumber();
                if (object.orderChange != null) {
                    if (typeof object.orderChange !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.orderChange: object expected");
                    message.orderChange = $root.bydfi.contract.OrderChange.fromObject(object.orderChange);
                }
                if (object.assetChange != null) {
                    if (typeof object.assetChange !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.assetChange: object expected");
                    message.assetChange = $root.bydfi.contract.AssetChange.fromObject(object.assetChange);
                }
                if (object.bonusNotify != null) {
                    if (typeof object.bonusNotify !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.bonusNotify: object expected");
                    message.bonusNotify = $root.bydfi.contract.BonusNotify.fromObject(object.bonusNotify);
                }
                if (object.leverageMode != null) {
                    if (typeof object.leverageMode !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.leverageMode: object expected");
                    message.leverageMode = $root.bydfi.contract.LeverageMode.fromObject(object.leverageMode);
                }
                if (object.notifyGeneric != null) {
                    if (typeof object.notifyGeneric !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.notifyGeneric: object expected");
                    message.notifyGeneric = $root.bydfi.contract.NotifyGeneric.fromObject(object.notifyGeneric);
                }
                if (object.liquidateRiskChange != null) {
                    if (typeof object.liquidateRiskChange !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.liquidateRiskChange: object expected");
                    message.liquidateRiskChange = $root.bydfi.contract.LiquidateRiskChange.fromObject(object.liquidateRiskChange);
                }
                if (object.marketOrderDeal != null) {
                    if (typeof object.marketOrderDeal !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.marketOrderDeal: object expected");
                    message.marketOrderDeal = $root.bydfi.contract.MarketOrderDeal.fromObject(object.marketOrderDeal);
                }
                if (object.orderDealDetail != null) {
                    if (typeof object.orderDealDetail !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.orderDealDetail: object expected");
                    message.orderDealDetail = $root.bydfi.contract.OrderDealDetail.fromObject(object.orderDealDetail);
                }
                if (object.contractPlanOrder != null) {
                    if (typeof object.contractPlanOrder !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.contractPlanOrder: object expected");
                    message.contractPlanOrder = $root.bydfi.contract.ContractPlanOrder.fromObject(object.contractPlanOrder);
                }
                if (object.positionModeResult != null) {
                    if (typeof object.positionModeResult !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.positionModeResult: object expected");
                    message.positionModeResult = $root.bydfi.contract.PositionModeResult.fromObject(object.positionModeResult);
                }
                if (object.positionChange != null) {
                    if (typeof object.positionChange !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.positionChange: object expected");
                    message.positionChange = $root.bydfi.contract.PositionChange.fromObject(object.positionChange);
                }
                if (object.positionReverseChange != null) {
                    if (typeof object.positionReverseChange !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.positionReverseChange: object expected");
                    message.positionReverseChange = $root.bydfi.contract.PositionReverseChange.fromObject(object.positionReverseChange);
                }
                if (object.userPreference != null) {
                    if (typeof object.userPreference !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.userPreference: object expected");
                    message.userPreference = $root.bydfi.contract.UserPreference.fromObject(object.userPreference);
                }
                if (object.contractStopOrder != null) {
                    if (typeof object.contractStopOrder !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.contractStopOrder: object expected");
                    message.contractStopOrder = $root.bydfi.contract.ContractStopOrder.fromObject(object.contractStopOrder);
                }
                if (object.contractUserRiskLimit != null) {
                    if (typeof object.contractUserRiskLimit !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.contractUserRiskLimit: object expected");
                    message.contractUserRiskLimit = $root.bydfi.contract.ContractUserRiskLimit.fromObject(object.contractUserRiskLimit);
                }
                if (object.contractStopPlanOrder != null) {
                    if (typeof object.contractStopPlanOrder !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.contractStopPlanOrder: object expected");
                    message.contractStopPlanOrder = $root.bydfi.contract.ContractStopPlanOrder.fromObject(object.contractStopPlanOrder);
                }
                if (object.contractTrackOrder != null) {
                    if (typeof object.contractTrackOrder !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.contractTrackOrder: object expected");
                    message.contractTrackOrder = $root.bydfi.contract.ContractTrackOrder.fromObject(object.contractTrackOrder);
                }
                if (object.orderChase != null) {
                    if (typeof object.orderChase !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.orderChase: object expected");
                    message.orderChase = $root.bydfi.contract.OrderChase.fromObject(object.orderChase);
                }
                if (object.eventContractPositionChange != null) {
                    if (typeof object.eventContractPositionChange !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.eventContractPositionChange: object expected");
                    message.eventContractPositionChange = $root.bydfi.contract.EventContractPositionChange.fromObject(object.eventContractPositionChange);
                }
                if (object.gridAssetTransferResult != null) {
                    if (typeof object.gridAssetTransferResult !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.gridAssetTransferResult: object expected");
                    message.gridAssetTransferResult = $root.bydfi.contract.GridAssetTransferResult.fromObject(object.gridAssetTransferResult);
                }
                if (object.gridContractRobot != null) {
                    if (typeof object.gridContractRobot !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.gridContractRobot: object expected");
                    message.gridContractRobot = $root.bydfi.contract.GridContractRobot.fromObject(object.gridContractRobot);
                }
                if (object.ucenterFaceAuthNotify != null) {
                    if (typeof object.ucenterFaceAuthNotify !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.ucenterFaceAuthNotify: object expected");
                    message.ucenterFaceAuthNotify = $root.bydfi.contract.UcenterFaceAuthNotify.fromObject(object.ucenterFaceAuthNotify);
                }
                if (object.openMultiAssetsResult != null) {
                    if (typeof object.openMultiAssetsResult !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.openMultiAssetsResult: object expected");
                    message.openMultiAssetsResult = $root.bydfi.contract.OpenMultiAssetsResult.fromObject(object.openMultiAssetsResult);
                }
                if (object.contractBlackWhite != null) {
                    if (typeof object.contractBlackWhite !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.contractBlackWhite: object expected");
                    message.contractBlackWhite = $root.bydfi.contract.ContractBlackWhite.fromObject(object.contractBlackWhite);
                }
                if (object.userTradeDeposit != null) {
                    if (typeof object.userTradeDeposit !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.userTradeDeposit: object expected");
                    message.userTradeDeposit = $root.bydfi.contract.UserTradeDeposit.fromObject(object.userTradeDeposit);
                }
                if (object.mdayPush != null) {
                    if (typeof object.mdayPush !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.mdayPush: object expected");
                    message.mdayPush = $root.bydfi.contract.MdayPush.fromObject(object.mdayPush);
                }
                if (object.chaseLimitOrderNotify != null) {
                    if (typeof object.chaseLimitOrderNotify !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.chaseLimitOrderNotify: object expected");
                    message.chaseLimitOrderNotify = $root.bydfi.contract.ChaseLimitOrderNotify.fromObject(object.chaseLimitOrderNotify);
                }
                if (object.spotEarnAssetAddMargin != null) {
                    if (typeof object.spotEarnAssetAddMargin !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.spotEarnAssetAddMargin: object expected");
                    message.spotEarnAssetAddMargin = $root.bydfi.contract.SpotEarnAssetAddMargin.fromObject(object.spotEarnAssetAddMargin);
                }
                if (object.spotEarnAssetCreateOrder != null) {
                    if (typeof object.spotEarnAssetCreateOrder !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.spotEarnAssetCreateOrder: object expected");
                    message.spotEarnAssetCreateOrder = $root.bydfi.contract.SpotEarnAssetCreateOrder.fromObject(object.spotEarnAssetCreateOrder);
                }
                if (object.coupon != null) {
                    if (typeof object.coupon !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.coupon: object expected");
                    message.coupon = $root.bydfi.contract.Coupon.fromObject(object.coupon);
                }
                if (object.eighthAnniversaryPush != null) {
                    if (typeof object.eighthAnniversaryPush !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.eighthAnniversaryPush: object expected");
                    message.eighthAnniversaryPush = $root.bydfi.contract.EighthAnniversaryPush.fromObject(object.eighthAnniversaryPush);
                }
                if (object.indexPrice != null) {
                    if (typeof object.indexPrice !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.indexPrice: object expected");
                    message.indexPrice = $root.bydfi.contract.IndexPrice.fromObject(object.indexPrice);
                }
                if (object.commonConfig != null) {
                    if (typeof object.commonConfig !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.commonConfig: object expected");
                    message.commonConfig = $root.bydfi.contract.CommonConfig.fromObject(object.commonConfig);
                }
                if (object.contractExtra != null) {
                    if (typeof object.contractExtra !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.contractExtra: object expected");
                    message.contractExtra = $root.bydfi.contract.ContractExtra.fromObject(object.contractExtra);
                }
                if (object.contract != null) {
                    if (typeof object.contract !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.contract: object expected");
                    message.contract = $root.bydfi.contract.Contract.fromObject(object.contract);
                }
                if (object.deal != null) {
                    if (typeof object.deal !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.deal: object expected");
                    message.deal = $root.bydfi.contract.Deal.fromObject(object.deal);
                }
                if (object.deals != null) {
                    if (typeof object.deals !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.deals: object expected");
                    message.deals = $root.bydfi.contract.Deals.fromObject(object.deals);
                }
                if (object.eventContract != null) {
                    if (typeof object.eventContract !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.eventContract: object expected");
                    message.eventContract = $root.bydfi.contract.EventContract.fromObject(object.eventContract);
                }
                if (object.gridContract != null) {
                    if (typeof object.gridContract !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.gridContract: object expected");
                    message.gridContract = $root.bydfi.contract.GridContract.fromObject(object.gridContract);
                }
                if (object.gridContractInvestMultiplier != null) {
                    if (typeof object.gridContractInvestMultiplier !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.gridContractInvestMultiplier: object expected");
                    message.gridContractInvestMultiplier = $root.bydfi.contract.GridContractInvestMultiplier.fromObject(object.gridContractInvestMultiplier);
                }
                if (object.usStocksContractTradeTimeChange != null) {
                    if (typeof object.usStocksContractTradeTimeChange !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.usStocksContractTradeTimeChange: object expected");
                    message.usStocksContractTradeTimeChange = $root.bydfi.contract.UsStocksContractTradeTimeChange.fromObject(object.usStocksContractTradeTimeChange);
                }
                if (object.marketOrderSetting != null) {
                    if (typeof object.marketOrderSetting !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.marketOrderSetting: object expected");
                    message.marketOrderSetting = $root.bydfi.contract.MarketOrderSetting.fromObject(object.marketOrderSetting);
                }
                if (object.wsKline != null) {
                    if (typeof object.wsKline !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.wsKline: object expected");
                    message.wsKline = $root.bydfi.contract.WsKLine.fromObject(object.wsKline);
                }
                if (object.fundingRate != null) {
                    if (typeof object.fundingRate !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.fundingRate: object expected");
                    message.fundingRate = $root.bydfi.contract.FundingRate.fromObject(object.fundingRate);
                }
                if (object.fairPrice != null) {
                    if (typeof object.fairPrice !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.fairPrice: object expected");
                    message.fairPrice = $root.bydfi.contract.FairPrice.fromObject(object.fairPrice);
                }
                if (object.depthStepInfo != null) {
                    if (typeof object.depthStepInfo !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.depthStepInfo: object expected");
                    message.depthStepInfo = $root.bydfi.contract.DepthStepInfo.fromObject(object.depthStepInfo);
                }
                if (object.depthInfo != null) {
                    if (typeof object.depthInfo !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.depthInfo: object expected");
                    message.depthInfo = $root.bydfi.contract.DepthInfo.fromObject(object.depthInfo);
                }
                if (object.depthMerge != null) {
                    if (typeof object.depthMerge !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.depthMerge: object expected");
                    message.depthMerge = $root.bydfi.contract.DepthMerge.fromObject(object.depthMerge);
                }
                if (object.tickerDetail != null) {
                    if (typeof object.tickerDetail !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.tickerDetail: object expected");
                    message.tickerDetail = $root.bydfi.contract.TickerDetail.fromObject(object.tickerDetail);
                }
                if (object.tickerList != null) {
                    if (typeof object.tickerList !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.tickerList: object expected");
                    message.tickerList = $root.bydfi.contract.TickerList.fromObject(object.tickerList);
                }
                if (object.tickList != null) {
                    if (typeof object.tickList !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.tickList: object expected");
                    message.tickList = $root.bydfi.contract.TickList.fromObject(object.tickList);
                }
                if (object.tickIncrementList != null) {
                    if (typeof object.tickIncrementList !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.tickIncrementList: object expected");
                    message.tickIncrementList = $root.bydfi.contract.TickIncrementList.fromObject(object.tickIncrementList);
                }
                if (object.allTickOrderBook != null) {
                    if (typeof object.allTickOrderBook !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.allTickOrderBook: object expected");
                    message.allTickOrderBook = $root.bydfi.contract.AllTickOrderBook.fromObject(object.allTickOrderBook);
                }
                if (object.polygonLULD != null) {
                    if (typeof object.polygonLULD !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.polygonLULD: object expected");
                    message.polygonLULD = $root.bydfi.contract.PolygonLULD.fromObject(object.polygonLULD);
                }
                if (object.polygonQuotes != null) {
                    if (typeof object.polygonQuotes !== "object")
                        throw TypeError(".bydfi.contract.ContractWrapper.polygonQuotes: object expected");
                    message.polygonQuotes = $root.bydfi.contract.PolygonQuotes.fromObject(object.polygonQuotes);
                }
                return message;
            };

            ContractWrapper.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.channel = "";
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.ts = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.ts = options.longs === String ? "0" : 0;
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.channel != null && message.hasOwnProperty("channel"))
                    object.channel = message.channel;
                if (message.ts != null && message.hasOwnProperty("ts"))
                    if (typeof message.ts === "number")
                        object.ts = options.longs === String ? String(message.ts) : message.ts;
                    else
                        object.ts = options.longs === String ? $util.Long.prototype.toString.call(message.ts) : options.longs === Number ? new $util.LongBits(message.ts.low >>> 0, message.ts.high >>> 0).toNumber() : message.ts;
                if (message.orderChange != null && message.hasOwnProperty("orderChange")) {
                    object.orderChange = $root.bydfi.contract.OrderChange.toObject(message.orderChange, options);
                    if (options.oneofs)
                        object.data = "orderChange";
                }
                if (message.assetChange != null && message.hasOwnProperty("assetChange")) {
                    object.assetChange = $root.bydfi.contract.AssetChange.toObject(message.assetChange, options);
                    if (options.oneofs)
                        object.data = "assetChange";
                }
                if (message.bonusNotify != null && message.hasOwnProperty("bonusNotify")) {
                    object.bonusNotify = $root.bydfi.contract.BonusNotify.toObject(message.bonusNotify, options);
                    if (options.oneofs)
                        object.data = "bonusNotify";
                }
                if (message.leverageMode != null && message.hasOwnProperty("leverageMode")) {
                    object.leverageMode = $root.bydfi.contract.LeverageMode.toObject(message.leverageMode, options);
                    if (options.oneofs)
                        object.data = "leverageMode";
                }
                if (message.notifyGeneric != null && message.hasOwnProperty("notifyGeneric")) {
                    object.notifyGeneric = $root.bydfi.contract.NotifyGeneric.toObject(message.notifyGeneric, options);
                    if (options.oneofs)
                        object.data = "notifyGeneric";
                }
                if (message.liquidateRiskChange != null && message.hasOwnProperty("liquidateRiskChange")) {
                    object.liquidateRiskChange = $root.bydfi.contract.LiquidateRiskChange.toObject(message.liquidateRiskChange, options);
                    if (options.oneofs)
                        object.data = "liquidateRiskChange";
                }
                if (message.marketOrderDeal != null && message.hasOwnProperty("marketOrderDeal")) {
                    object.marketOrderDeal = $root.bydfi.contract.MarketOrderDeal.toObject(message.marketOrderDeal, options);
                    if (options.oneofs)
                        object.data = "marketOrderDeal";
                }
                if (message.orderDealDetail != null && message.hasOwnProperty("orderDealDetail")) {
                    object.orderDealDetail = $root.bydfi.contract.OrderDealDetail.toObject(message.orderDealDetail, options);
                    if (options.oneofs)
                        object.data = "orderDealDetail";
                }
                if (message.contractPlanOrder != null && message.hasOwnProperty("contractPlanOrder")) {
                    object.contractPlanOrder = $root.bydfi.contract.ContractPlanOrder.toObject(message.contractPlanOrder, options);
                    if (options.oneofs)
                        object.data = "contractPlanOrder";
                }
                if (message.positionModeResult != null && message.hasOwnProperty("positionModeResult")) {
                    object.positionModeResult = $root.bydfi.contract.PositionModeResult.toObject(message.positionModeResult, options);
                    if (options.oneofs)
                        object.data = "positionModeResult";
                }
                if (message.positionChange != null && message.hasOwnProperty("positionChange")) {
                    object.positionChange = $root.bydfi.contract.PositionChange.toObject(message.positionChange, options);
                    if (options.oneofs)
                        object.data = "positionChange";
                }
                if (message.positionReverseChange != null && message.hasOwnProperty("positionReverseChange")) {
                    object.positionReverseChange = $root.bydfi.contract.PositionReverseChange.toObject(message.positionReverseChange, options);
                    if (options.oneofs)
                        object.data = "positionReverseChange";
                }
                if (message.userPreference != null && message.hasOwnProperty("userPreference")) {
                    object.userPreference = $root.bydfi.contract.UserPreference.toObject(message.userPreference, options);
                    if (options.oneofs)
                        object.data = "userPreference";
                }
                if (message.contractStopOrder != null && message.hasOwnProperty("contractStopOrder")) {
                    object.contractStopOrder = $root.bydfi.contract.ContractStopOrder.toObject(message.contractStopOrder, options);
                    if (options.oneofs)
                        object.data = "contractStopOrder";
                }
                if (message.contractUserRiskLimit != null && message.hasOwnProperty("contractUserRiskLimit")) {
                    object.contractUserRiskLimit = $root.bydfi.contract.ContractUserRiskLimit.toObject(message.contractUserRiskLimit, options);
                    if (options.oneofs)
                        object.data = "contractUserRiskLimit";
                }
                if (message.contractStopPlanOrder != null && message.hasOwnProperty("contractStopPlanOrder")) {
                    object.contractStopPlanOrder = $root.bydfi.contract.ContractStopPlanOrder.toObject(message.contractStopPlanOrder, options);
                    if (options.oneofs)
                        object.data = "contractStopPlanOrder";
                }
                if (message.contractTrackOrder != null && message.hasOwnProperty("contractTrackOrder")) {
                    object.contractTrackOrder = $root.bydfi.contract.ContractTrackOrder.toObject(message.contractTrackOrder, options);
                    if (options.oneofs)
                        object.data = "contractTrackOrder";
                }
                if (message.orderChase != null && message.hasOwnProperty("orderChase")) {
                    object.orderChase = $root.bydfi.contract.OrderChase.toObject(message.orderChase, options);
                    if (options.oneofs)
                        object.data = "orderChase";
                }
                if (message.eventContractPositionChange != null && message.hasOwnProperty("eventContractPositionChange")) {
                    object.eventContractPositionChange = $root.bydfi.contract.EventContractPositionChange.toObject(message.eventContractPositionChange, options);
                    if (options.oneofs)
                        object.data = "eventContractPositionChange";
                }
                if (message.gridAssetTransferResult != null && message.hasOwnProperty("gridAssetTransferResult")) {
                    object.gridAssetTransferResult = $root.bydfi.contract.GridAssetTransferResult.toObject(message.gridAssetTransferResult, options);
                    if (options.oneofs)
                        object.data = "gridAssetTransferResult";
                }
                if (message.gridContractRobot != null && message.hasOwnProperty("gridContractRobot")) {
                    object.gridContractRobot = $root.bydfi.contract.GridContractRobot.toObject(message.gridContractRobot, options);
                    if (options.oneofs)
                        object.data = "gridContractRobot";
                }
                if (message.ucenterFaceAuthNotify != null && message.hasOwnProperty("ucenterFaceAuthNotify")) {
                    object.ucenterFaceAuthNotify = $root.bydfi.contract.UcenterFaceAuthNotify.toObject(message.ucenterFaceAuthNotify, options);
                    if (options.oneofs)
                        object.data = "ucenterFaceAuthNotify";
                }
                if (message.openMultiAssetsResult != null && message.hasOwnProperty("openMultiAssetsResult")) {
                    object.openMultiAssetsResult = $root.bydfi.contract.OpenMultiAssetsResult.toObject(message.openMultiAssetsResult, options);
                    if (options.oneofs)
                        object.data = "openMultiAssetsResult";
                }
                if (message.contractBlackWhite != null && message.hasOwnProperty("contractBlackWhite")) {
                    object.contractBlackWhite = $root.bydfi.contract.ContractBlackWhite.toObject(message.contractBlackWhite, options);
                    if (options.oneofs)
                        object.data = "contractBlackWhite";
                }
                if (message.userTradeDeposit != null && message.hasOwnProperty("userTradeDeposit")) {
                    object.userTradeDeposit = $root.bydfi.contract.UserTradeDeposit.toObject(message.userTradeDeposit, options);
                    if (options.oneofs)
                        object.data = "userTradeDeposit";
                }
                if (message.mdayPush != null && message.hasOwnProperty("mdayPush")) {
                    object.mdayPush = $root.bydfi.contract.MdayPush.toObject(message.mdayPush, options);
                    if (options.oneofs)
                        object.data = "mdayPush";
                }
                if (message.chaseLimitOrderNotify != null && message.hasOwnProperty("chaseLimitOrderNotify")) {
                    object.chaseLimitOrderNotify = $root.bydfi.contract.ChaseLimitOrderNotify.toObject(message.chaseLimitOrderNotify, options);
                    if (options.oneofs)
                        object.data = "chaseLimitOrderNotify";
                }
                if (message.spotEarnAssetAddMargin != null && message.hasOwnProperty("spotEarnAssetAddMargin")) {
                    object.spotEarnAssetAddMargin = $root.bydfi.contract.SpotEarnAssetAddMargin.toObject(message.spotEarnAssetAddMargin, options);
                    if (options.oneofs)
                        object.data = "spotEarnAssetAddMargin";
                }
                if (message.spotEarnAssetCreateOrder != null && message.hasOwnProperty("spotEarnAssetCreateOrder")) {
                    object.spotEarnAssetCreateOrder = $root.bydfi.contract.SpotEarnAssetCreateOrder.toObject(message.spotEarnAssetCreateOrder, options);
                    if (options.oneofs)
                        object.data = "spotEarnAssetCreateOrder";
                }
                if (message.coupon != null && message.hasOwnProperty("coupon")) {
                    object.coupon = $root.bydfi.contract.Coupon.toObject(message.coupon, options);
                    if (options.oneofs)
                        object.data = "coupon";
                }
                if (message.eighthAnniversaryPush != null && message.hasOwnProperty("eighthAnniversaryPush")) {
                    object.eighthAnniversaryPush = $root.bydfi.contract.EighthAnniversaryPush.toObject(message.eighthAnniversaryPush, options);
                    if (options.oneofs)
                        object.data = "eighthAnniversaryPush";
                }
                if (message.indexPrice != null && message.hasOwnProperty("indexPrice")) {
                    object.indexPrice = $root.bydfi.contract.IndexPrice.toObject(message.indexPrice, options);
                    if (options.oneofs)
                        object.data = "indexPrice";
                }
                if (message.commonConfig != null && message.hasOwnProperty("commonConfig")) {
                    object.commonConfig = $root.bydfi.contract.CommonConfig.toObject(message.commonConfig, options);
                    if (options.oneofs)
                        object.data = "commonConfig";
                }
                if (message.contractExtra != null && message.hasOwnProperty("contractExtra")) {
                    object.contractExtra = $root.bydfi.contract.ContractExtra.toObject(message.contractExtra, options);
                    if (options.oneofs)
                        object.data = "contractExtra";
                }
                if (message.contract != null && message.hasOwnProperty("contract")) {
                    object.contract = $root.bydfi.contract.Contract.toObject(message.contract, options);
                    if (options.oneofs)
                        object.data = "contract";
                }
                if (message.deal != null && message.hasOwnProperty("deal")) {
                    object.deal = $root.bydfi.contract.Deal.toObject(message.deal, options);
                    if (options.oneofs)
                        object.data = "deal";
                }
                if (message.deals != null && message.hasOwnProperty("deals")) {
                    object.deals = $root.bydfi.contract.Deals.toObject(message.deals, options);
                    if (options.oneofs)
                        object.data = "deals";
                }
                if (message.eventContract != null && message.hasOwnProperty("eventContract")) {
                    object.eventContract = $root.bydfi.contract.EventContract.toObject(message.eventContract, options);
                    if (options.oneofs)
                        object.data = "eventContract";
                }
                if (message.gridContract != null && message.hasOwnProperty("gridContract")) {
                    object.gridContract = $root.bydfi.contract.GridContract.toObject(message.gridContract, options);
                    if (options.oneofs)
                        object.data = "gridContract";
                }
                if (message.gridContractInvestMultiplier != null && message.hasOwnProperty("gridContractInvestMultiplier")) {
                    object.gridContractInvestMultiplier = $root.bydfi.contract.GridContractInvestMultiplier.toObject(message.gridContractInvestMultiplier, options);
                    if (options.oneofs)
                        object.data = "gridContractInvestMultiplier";
                }
                if (message.usStocksContractTradeTimeChange != null && message.hasOwnProperty("usStocksContractTradeTimeChange")) {
                    object.usStocksContractTradeTimeChange = $root.bydfi.contract.UsStocksContractTradeTimeChange.toObject(message.usStocksContractTradeTimeChange, options);
                    if (options.oneofs)
                        object.data = "usStocksContractTradeTimeChange";
                }
                if (message.fairPrice != null && message.hasOwnProperty("fairPrice")) {
                    object.fairPrice = $root.bydfi.contract.FairPrice.toObject(message.fairPrice, options);
                    if (options.oneofs)
                        object.data = "fairPrice";
                }
                if (message.depthStepInfo != null && message.hasOwnProperty("depthStepInfo")) {
                    object.depthStepInfo = $root.bydfi.contract.DepthStepInfo.toObject(message.depthStepInfo, options);
                    if (options.oneofs)
                        object.data = "depthStepInfo";
                }
                if (message.depthInfo != null && message.hasOwnProperty("depthInfo")) {
                    object.depthInfo = $root.bydfi.contract.DepthInfo.toObject(message.depthInfo, options);
                    if (options.oneofs)
                        object.data = "depthInfo";
                }
                if (message.depthMerge != null && message.hasOwnProperty("depthMerge")) {
                    object.depthMerge = $root.bydfi.contract.DepthMerge.toObject(message.depthMerge, options);
                    if (options.oneofs)
                        object.data = "depthMerge";
                }
                if (message.tickerDetail != null && message.hasOwnProperty("tickerDetail")) {
                    object.tickerDetail = $root.bydfi.contract.TickerDetail.toObject(message.tickerDetail, options);
                    if (options.oneofs)
                        object.data = "tickerDetail";
                }
                if (message.tickerList != null && message.hasOwnProperty("tickerList")) {
                    object.tickerList = $root.bydfi.contract.TickerList.toObject(message.tickerList, options);
                    if (options.oneofs)
                        object.data = "tickerList";
                }
                if (message.tickList != null && message.hasOwnProperty("tickList")) {
                    object.tickList = $root.bydfi.contract.TickList.toObject(message.tickList, options);
                    if (options.oneofs)
                        object.data = "tickList";
                }
                if (message.tickIncrementList != null && message.hasOwnProperty("tickIncrementList")) {
                    object.tickIncrementList = $root.bydfi.contract.TickIncrementList.toObject(message.tickIncrementList, options);
                    if (options.oneofs)
                        object.data = "tickIncrementList";
                }
                if (message.allTickOrderBook != null && message.hasOwnProperty("allTickOrderBook")) {
                    object.allTickOrderBook = $root.bydfi.contract.AllTickOrderBook.toObject(message.allTickOrderBook, options);
                    if (options.oneofs)
                        object.data = "allTickOrderBook";
                }
                if (message.polygonLULD != null && message.hasOwnProperty("polygonLULD")) {
                    object.polygonLULD = $root.bydfi.contract.PolygonLULD.toObject(message.polygonLULD, options);
                    if (options.oneofs)
                        object.data = "polygonLULD";
                }
                if (message.polygonQuotes != null && message.hasOwnProperty("polygonQuotes")) {
                    object.polygonQuotes = $root.bydfi.contract.PolygonQuotes.toObject(message.polygonQuotes, options);
                    if (options.oneofs)
                        object.data = "polygonQuotes";
                }
                if (message.marketOrderSetting != null && message.hasOwnProperty("marketOrderSetting")) {
                    object.marketOrderSetting = $root.bydfi.contract.MarketOrderSetting.toObject(message.marketOrderSetting, options);
                    if (options.oneofs)
                        object.data = "marketOrderSetting";
                }
                if (message.wsKline != null && message.hasOwnProperty("wsKline")) {
                    object.wsKline = $root.bydfi.contract.WsKLine.toObject(message.wsKline, options);
                    if (options.oneofs)
                        object.data = "wsKline";
                }
                if (message.fundingRate != null && message.hasOwnProperty("fundingRate")) {
                    object.fundingRate = $root.bydfi.contract.FundingRate.toObject(message.fundingRate, options);
                    if (options.oneofs)
                        object.data = "fundingRate";
                }
                return object;
            };

            ContractWrapper.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return ContractWrapper;
        })();

        contract.Coupon = (function() {

            function Coupon(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            Coupon.prototype.couponId = "";
            Coupon.prototype.couponInnerName = "";
            Coupon.prototype.bizType = "";
            Coupon.prototype.couponType = "";
            Coupon.prototype.state = "";
            Coupon.prototype.awardType = null;
            Coupon.prototype.couponAmount = null;
            Coupon.prototype.settleAmount = null;
            Coupon.prototype.currency = null;
            Coupon.prototype.grantTime = null;
            Coupon.prototype.beginTime = null;
            Coupon.prototype.settleTime = null;
            Coupon.prototype.expireTime = null;
            Coupon.prototype.kycLevel = null;
            Coupon.prototype.orderId = null;
            Coupon.prototype.positionId = null;

            var $oneOfFields;

            Object.defineProperty(Coupon.prototype, "_awardType", {
                get: $util.oneOfGetter($oneOfFields = ["awardType"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Coupon.prototype, "_couponAmount", {
                get: $util.oneOfGetter($oneOfFields = ["couponAmount"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Coupon.prototype, "_settleAmount", {
                get: $util.oneOfGetter($oneOfFields = ["settleAmount"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Coupon.prototype, "_currency", {
                get: $util.oneOfGetter($oneOfFields = ["currency"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Coupon.prototype, "_grantTime", {
                get: $util.oneOfGetter($oneOfFields = ["grantTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Coupon.prototype, "_beginTime", {
                get: $util.oneOfGetter($oneOfFields = ["beginTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Coupon.prototype, "_settleTime", {
                get: $util.oneOfGetter($oneOfFields = ["settleTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Coupon.prototype, "_expireTime", {
                get: $util.oneOfGetter($oneOfFields = ["expireTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Coupon.prototype, "_kycLevel", {
                get: $util.oneOfGetter($oneOfFields = ["kycLevel"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Coupon.prototype, "_orderId", {
                get: $util.oneOfGetter($oneOfFields = ["orderId"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Coupon.prototype, "_positionId", {
                get: $util.oneOfGetter($oneOfFields = ["positionId"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Coupon.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.Coupon();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.couponId = reader.string();
                            break;
                        }
                    case 2: {
                            message.couponInnerName = reader.string();
                            break;
                        }
                    case 3: {
                            message.bizType = reader.string();
                            break;
                        }
                    case 4: {
                            message.couponType = reader.string();
                            break;
                        }
                    case 5: {
                            message.state = reader.string();
                            break;
                        }
                    case 6: {
                            message.awardType = reader.string();
                            break;
                        }
                    case 7: {
                            message.couponAmount = reader.string();
                            break;
                        }
                    case 8: {
                            message.settleAmount = reader.string();
                            break;
                        }
                    case 9: {
                            message.currency = reader.string();
                            break;
                        }
                    case 10: {
                            message.grantTime = reader.int64();
                            break;
                        }
                    case 11: {
                            message.beginTime = reader.int64();
                            break;
                        }
                    case 12: {
                            message.settleTime = reader.int64();
                            break;
                        }
                    case 13: {
                            message.expireTime = reader.int64();
                            break;
                        }
                    case 14: {
                            message.kycLevel = reader.int32();
                            break;
                        }
                    case 15: {
                            message.orderId = reader.string();
                            break;
                        }
                    case 16: {
                            message.positionId = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            Coupon.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.Coupon)
                    return object;
                var message = new $root.bydfi.contract.Coupon();
                if (object.couponId != null)
                    message.couponId = String(object.couponId);
                if (object.couponInnerName != null)
                    message.couponInnerName = String(object.couponInnerName);
                if (object.bizType != null)
                    message.bizType = String(object.bizType);
                if (object.couponType != null)
                    message.couponType = String(object.couponType);
                if (object.state != null)
                    message.state = String(object.state);
                if (object.awardType != null)
                    message.awardType = String(object.awardType);
                if (object.couponAmount != null)
                    message.couponAmount = String(object.couponAmount);
                if (object.settleAmount != null)
                    message.settleAmount = String(object.settleAmount);
                if (object.currency != null)
                    message.currency = String(object.currency);
                if (object.grantTime != null)
                    if ($util.Long)
                        (message.grantTime = $util.Long.fromValue(object.grantTime)).unsigned = false;
                    else if (typeof object.grantTime === "string")
                        message.grantTime = parseInt(object.grantTime, 10);
                    else if (typeof object.grantTime === "number")
                        message.grantTime = object.grantTime;
                    else if (typeof object.grantTime === "object")
                        message.grantTime = new $util.LongBits(object.grantTime.low >>> 0, object.grantTime.high >>> 0).toNumber();
                if (object.beginTime != null)
                    if ($util.Long)
                        (message.beginTime = $util.Long.fromValue(object.beginTime)).unsigned = false;
                    else if (typeof object.beginTime === "string")
                        message.beginTime = parseInt(object.beginTime, 10);
                    else if (typeof object.beginTime === "number")
                        message.beginTime = object.beginTime;
                    else if (typeof object.beginTime === "object")
                        message.beginTime = new $util.LongBits(object.beginTime.low >>> 0, object.beginTime.high >>> 0).toNumber();
                if (object.settleTime != null)
                    if ($util.Long)
                        (message.settleTime = $util.Long.fromValue(object.settleTime)).unsigned = false;
                    else if (typeof object.settleTime === "string")
                        message.settleTime = parseInt(object.settleTime, 10);
                    else if (typeof object.settleTime === "number")
                        message.settleTime = object.settleTime;
                    else if (typeof object.settleTime === "object")
                        message.settleTime = new $util.LongBits(object.settleTime.low >>> 0, object.settleTime.high >>> 0).toNumber();
                if (object.expireTime != null)
                    if ($util.Long)
                        (message.expireTime = $util.Long.fromValue(object.expireTime)).unsigned = false;
                    else if (typeof object.expireTime === "string")
                        message.expireTime = parseInt(object.expireTime, 10);
                    else if (typeof object.expireTime === "number")
                        message.expireTime = object.expireTime;
                    else if (typeof object.expireTime === "object")
                        message.expireTime = new $util.LongBits(object.expireTime.low >>> 0, object.expireTime.high >>> 0).toNumber();
                if (object.kycLevel != null)
                    message.kycLevel = object.kycLevel | 0;
                if (object.orderId != null)
                    message.orderId = String(object.orderId);
                if (object.positionId != null)
                    message.positionId = String(object.positionId);
                return message;
            };

            Coupon.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.couponId = "";
                    object.couponInnerName = "";
                    object.bizType = "";
                    object.couponType = "";
                    object.state = "";
                }
                if (message.couponId != null && message.hasOwnProperty("couponId"))
                    object.couponId = message.couponId;
                if (message.couponInnerName != null && message.hasOwnProperty("couponInnerName"))
                    object.couponInnerName = message.couponInnerName;
                if (message.bizType != null && message.hasOwnProperty("bizType"))
                    object.bizType = message.bizType;
                if (message.couponType != null && message.hasOwnProperty("couponType"))
                    object.couponType = message.couponType;
                if (message.state != null && message.hasOwnProperty("state"))
                    object.state = message.state;
                if (message.awardType != null && message.hasOwnProperty("awardType")) {
                    object.awardType = message.awardType;
                    if (options.oneofs)
                        object._awardType = "awardType";
                }
                if (message.couponAmount != null && message.hasOwnProperty("couponAmount")) {
                    object.couponAmount = message.couponAmount;
                    if (options.oneofs)
                        object._couponAmount = "couponAmount";
                }
                if (message.settleAmount != null && message.hasOwnProperty("settleAmount")) {
                    object.settleAmount = message.settleAmount;
                    if (options.oneofs)
                        object._settleAmount = "settleAmount";
                }
                if (message.currency != null && message.hasOwnProperty("currency")) {
                    object.currency = message.currency;
                    if (options.oneofs)
                        object._currency = "currency";
                }
                if (message.grantTime != null && message.hasOwnProperty("grantTime")) {
                    if (typeof message.grantTime === "number")
                        object.grantTime = options.longs === String ? String(message.grantTime) : message.grantTime;
                    else
                        object.grantTime = options.longs === String ? $util.Long.prototype.toString.call(message.grantTime) : options.longs === Number ? new $util.LongBits(message.grantTime.low >>> 0, message.grantTime.high >>> 0).toNumber() : message.grantTime;
                    if (options.oneofs)
                        object._grantTime = "grantTime";
                }
                if (message.beginTime != null && message.hasOwnProperty("beginTime")) {
                    if (typeof message.beginTime === "number")
                        object.beginTime = options.longs === String ? String(message.beginTime) : message.beginTime;
                    else
                        object.beginTime = options.longs === String ? $util.Long.prototype.toString.call(message.beginTime) : options.longs === Number ? new $util.LongBits(message.beginTime.low >>> 0, message.beginTime.high >>> 0).toNumber() : message.beginTime;
                    if (options.oneofs)
                        object._beginTime = "beginTime";
                }
                if (message.settleTime != null && message.hasOwnProperty("settleTime")) {
                    if (typeof message.settleTime === "number")
                        object.settleTime = options.longs === String ? String(message.settleTime) : message.settleTime;
                    else
                        object.settleTime = options.longs === String ? $util.Long.prototype.toString.call(message.settleTime) : options.longs === Number ? new $util.LongBits(message.settleTime.low >>> 0, message.settleTime.high >>> 0).toNumber() : message.settleTime;
                    if (options.oneofs)
                        object._settleTime = "settleTime";
                }
                if (message.expireTime != null && message.hasOwnProperty("expireTime")) {
                    if (typeof message.expireTime === "number")
                        object.expireTime = options.longs === String ? String(message.expireTime) : message.expireTime;
                    else
                        object.expireTime = options.longs === String ? $util.Long.prototype.toString.call(message.expireTime) : options.longs === Number ? new $util.LongBits(message.expireTime.low >>> 0, message.expireTime.high >>> 0).toNumber() : message.expireTime;
                    if (options.oneofs)
                        object._expireTime = "expireTime";
                }
                if (message.kycLevel != null && message.hasOwnProperty("kycLevel")) {
                    object.kycLevel = message.kycLevel;
                    if (options.oneofs)
                        object._kycLevel = "kycLevel";
                }
                if (message.orderId != null && message.hasOwnProperty("orderId")) {
                    object.orderId = message.orderId;
                    if (options.oneofs)
                        object._orderId = "orderId";
                }
                if (message.positionId != null && message.hasOwnProperty("positionId")) {
                    object.positionId = message.positionId;
                    if (options.oneofs)
                        object._positionId = "positionId";
                }
                return object;
            };

            Coupon.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return Coupon;
        })();

        contract.CycleConfig = (function() {

            function CycleConfig(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            CycleConfig.prototype.val = 0;
            CycleConfig.prototype.upPayRate = "";
            CycleConfig.prototype.downPayRate = "";

            CycleConfig.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.CycleConfig();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.val = reader.int32();
                            break;
                        }
                    case 2: {
                            message.upPayRate = reader.string();
                            break;
                        }
                    case 3: {
                            message.downPayRate = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            CycleConfig.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.CycleConfig)
                    return object;
                var message = new $root.bydfi.contract.CycleConfig();
                if (object.val != null)
                    message.val = object.val | 0;
                if (object.upPayRate != null)
                    message.upPayRate = String(object.upPayRate);
                if (object.downPayRate != null)
                    message.downPayRate = String(object.downPayRate);
                return message;
            };

            CycleConfig.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.val = 0;
                    object.upPayRate = "";
                    object.downPayRate = "";
                }
                if (message.val != null && message.hasOwnProperty("val"))
                    object.val = message.val;
                if (message.upPayRate != null && message.hasOwnProperty("upPayRate"))
                    object.upPayRate = message.upPayRate;
                if (message.downPayRate != null && message.hasOwnProperty("downPayRate"))
                    object.downPayRate = message.downPayRate;
                return object;
            };

            CycleConfig.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return CycleConfig;
        })();

        contract.CycleConfigList = (function() {

            function CycleConfigList(properties) {
                this.cycleConfigs = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            CycleConfigList.prototype.cycleConfigs = $util.emptyArray;

            CycleConfigList.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.CycleConfigList();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            if (!(message.cycleConfigs && message.cycleConfigs.length))
                                message.cycleConfigs = [];
                            message.cycleConfigs.push($root.bydfi.contract.CycleConfig.decode(reader, reader.uint32()));
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            CycleConfigList.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.CycleConfigList)
                    return object;
                var message = new $root.bydfi.contract.CycleConfigList();
                if (object.cycleConfigs) {
                    if (!Array.isArray(object.cycleConfigs))
                        throw TypeError(".bydfi.contract.CycleConfigList.cycleConfigs: array expected");
                    message.cycleConfigs = [];
                    for (var i = 0; i < object.cycleConfigs.length; ++i) {
                        if (typeof object.cycleConfigs[i] !== "object")
                            throw TypeError(".bydfi.contract.CycleConfigList.cycleConfigs: object expected");
                        message.cycleConfigs[i] = $root.bydfi.contract.CycleConfig.fromObject(object.cycleConfigs[i]);
                    }
                }
                return message;
            };

            CycleConfigList.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults)
                    object.cycleConfigs = [];
                if (message.cycleConfigs && message.cycleConfigs.length) {
                    object.cycleConfigs = [];
                    for (var j = 0; j < message.cycleConfigs.length; ++j)
                        object.cycleConfigs[j] = $root.bydfi.contract.CycleConfig.toObject(message.cycleConfigs[j], options);
                }
                return object;
            };

            CycleConfigList.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return CycleConfigList;
        })();

        contract.Deal = (function() {

            function Deal(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            Deal.prototype.p = null;
            Deal.prototype.v = null;
            Deal.prototype.t = null;
            Deal.prototype.o = null;
            Deal.prototype.m = null;
            Deal.prototype.ts = null;
            Deal.prototype.i = null;
            Deal.prototype.cts = $util.Long ? $util.Long.fromBits(0,0,false) : 0;

            var $oneOfFields;

            Object.defineProperty(Deal.prototype, "_p", {
                get: $util.oneOfGetter($oneOfFields = ["p"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Deal.prototype, "_v", {
                get: $util.oneOfGetter($oneOfFields = ["v"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Deal.prototype, "_t", {
                get: $util.oneOfGetter($oneOfFields = ["t"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Deal.prototype, "_o", {
                get: $util.oneOfGetter($oneOfFields = ["o"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Deal.prototype, "_m", {
                get: $util.oneOfGetter($oneOfFields = ["m"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Deal.prototype, "_ts", {
                get: $util.oneOfGetter($oneOfFields = ["ts"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Deal.prototype, "_i", {
                get: $util.oneOfGetter($oneOfFields = ["i"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Deal.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.Deal();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.p = reader.string();
                            break;
                        }
                    case 2: {
                            message.v = reader.string();
                            break;
                        }
                    case 3: {
                            message.t = reader.int32();
                            break;
                        }
                    case 4: {
                            message.o = reader.int32();
                            break;
                        }
                    case 5: {
                            message.m = reader.int32();
                            break;
                        }
                    case 6: {
                            message.ts = reader.int64();
                            break;
                        }
                    case 7: {
                            message.i = reader.int64();
                            break;
                        }
                    case 8: {
                            message.cts = reader.int64();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            Deal.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.Deal)
                    return object;
                var message = new $root.bydfi.contract.Deal();
                if (object.p != null)
                    message.p = String(object.p);
                if (object.v != null)
                    message.v = String(object.v);
                if (object.t != null)
                    message.t = object.t | 0;
                if (object.o != null)
                    message.o = object.o | 0;
                if (object.m != null)
                    message.m = object.m | 0;
                if (object.ts != null)
                    if ($util.Long)
                        (message.ts = $util.Long.fromValue(object.ts)).unsigned = false;
                    else if (typeof object.ts === "string")
                        message.ts = parseInt(object.ts, 10);
                    else if (typeof object.ts === "number")
                        message.ts = object.ts;
                    else if (typeof object.ts === "object")
                        message.ts = new $util.LongBits(object.ts.low >>> 0, object.ts.high >>> 0).toNumber();
                if (object.i != null)
                    if ($util.Long)
                        (message.i = $util.Long.fromValue(object.i)).unsigned = false;
                    else if (typeof object.i === "string")
                        message.i = parseInt(object.i, 10);
                    else if (typeof object.i === "number")
                        message.i = object.i;
                    else if (typeof object.i === "object")
                        message.i = new $util.LongBits(object.i.low >>> 0, object.i.high >>> 0).toNumber();
                if (object.cts != null)
                    if ($util.Long)
                        (message.cts = $util.Long.fromValue(object.cts)).unsigned = false;
                    else if (typeof object.cts === "string")
                        message.cts = parseInt(object.cts, 10);
                    else if (typeof object.cts === "number")
                        message.cts = object.cts;
                    else if (typeof object.cts === "object")
                        message.cts = new $util.LongBits(object.cts.low >>> 0, object.cts.high >>> 0).toNumber();
                return message;
            };

            Deal.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults)
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.cts = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.cts = options.longs === String ? "0" : 0;
                if (message.p != null && message.hasOwnProperty("p")) {
                    object.p = message.p;
                    if (options.oneofs)
                        object._p = "p";
                }
                if (message.v != null && message.hasOwnProperty("v")) {
                    object.v = message.v;
                    if (options.oneofs)
                        object._v = "v";
                }
                if (message.t != null && message.hasOwnProperty("t")) {
                    object.t = message.t;
                    if (options.oneofs)
                        object._t = "t";
                }
                if (message.o != null && message.hasOwnProperty("o")) {
                    object.o = message.o;
                    if (options.oneofs)
                        object._o = "o";
                }
                if (message.m != null && message.hasOwnProperty("m")) {
                    object.m = message.m;
                    if (options.oneofs)
                        object._m = "m";
                }
                if (message.ts != null && message.hasOwnProperty("ts")) {
                    if (typeof message.ts === "number")
                        object.ts = options.longs === String ? String(message.ts) : message.ts;
                    else
                        object.ts = options.longs === String ? $util.Long.prototype.toString.call(message.ts) : options.longs === Number ? new $util.LongBits(message.ts.low >>> 0, message.ts.high >>> 0).toNumber() : message.ts;
                    if (options.oneofs)
                        object._ts = "ts";
                }
                if (message.i != null && message.hasOwnProperty("i")) {
                    if (typeof message.i === "number")
                        object.i = options.longs === String ? String(message.i) : message.i;
                    else
                        object.i = options.longs === String ? $util.Long.prototype.toString.call(message.i) : options.longs === Number ? new $util.LongBits(message.i.low >>> 0, message.i.high >>> 0).toNumber() : message.i;
                    if (options.oneofs)
                        object._i = "i";
                }
                if (message.cts != null && message.hasOwnProperty("cts"))
                    if (typeof message.cts === "number")
                        object.cts = options.longs === String ? String(message.cts) : message.cts;
                    else
                        object.cts = options.longs === String ? $util.Long.prototype.toString.call(message.cts) : options.longs === Number ? new $util.LongBits(message.cts.low >>> 0, message.cts.high >>> 0).toNumber() : message.cts;
                return object;
            };

            Deal.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return Deal;
        })();

        contract.Deals = (function() {

            function Deals(properties) {
                this.deals = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            Deals.prototype.deals = $util.emptyArray;

            Deals.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.Deals();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            if (!(message.deals && message.deals.length))
                                message.deals = [];
                            message.deals.push($root.bydfi.contract.Deal.decode(reader, reader.uint32()));
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            Deals.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.Deals)
                    return object;
                var message = new $root.bydfi.contract.Deals();
                if (object.deals) {
                    if (!Array.isArray(object.deals))
                        throw TypeError(".bydfi.contract.Deals.deals: array expected");
                    message.deals = [];
                    for (var i = 0; i < object.deals.length; ++i) {
                        if (typeof object.deals[i] !== "object")
                            throw TypeError(".bydfi.contract.Deals.deals: object expected");
                        message.deals[i] = $root.bydfi.contract.Deal.fromObject(object.deals[i]);
                    }
                }
                return message;
            };

            Deals.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults)
                    object.deals = [];
                if (message.deals && message.deals.length) {
                    object.deals = [];
                    for (var j = 0; j < message.deals.length; ++j)
                        object.deals[j] = $root.bydfi.contract.Deal.toObject(message.deals[j], options);
                }
                return object;
            };

            Deals.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return Deals;
        })();

        contract.DepthInfo = (function() {

            function DepthInfo(properties) {
                this.asks = [];
                this.bids = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            DepthInfo.prototype.asks = $util.emptyArray;
            DepthInfo.prototype.bids = $util.emptyArray;
            DepthInfo.prototype.version = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            DepthInfo.prototype.cts = $util.Long ? $util.Long.fromBits(0,0,false) : 0;

            DepthInfo.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.DepthInfo();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            if (!(message.asks && message.asks.length))
                                message.asks = [];
                            message.asks.push($root.bydfi.contract.DepthItem.decode(reader, reader.uint32()));
                            break;
                        }
                    case 2: {
                            if (!(message.bids && message.bids.length))
                                message.bids = [];
                            message.bids.push($root.bydfi.contract.DepthItem.decode(reader, reader.uint32()));
                            break;
                        }
                    case 3: {
                            message.version = reader.int64();
                            break;
                        }
                    case 4: {
                            message.cts = reader.int64();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            DepthInfo.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.DepthInfo)
                    return object;
                var message = new $root.bydfi.contract.DepthInfo();
                if (object.asks) {
                    if (!Array.isArray(object.asks))
                        throw TypeError(".bydfi.contract.DepthInfo.asks: array expected");
                    message.asks = [];
                    for (var i = 0; i < object.asks.length; ++i) {
                        if (typeof object.asks[i] !== "object")
                            throw TypeError(".bydfi.contract.DepthInfo.asks: object expected");
                        message.asks[i] = $root.bydfi.contract.DepthItem.fromObject(object.asks[i]);
                    }
                }
                if (object.bids) {
                    if (!Array.isArray(object.bids))
                        throw TypeError(".bydfi.contract.DepthInfo.bids: array expected");
                    message.bids = [];
                    for (var i = 0; i < object.bids.length; ++i) {
                        if (typeof object.bids[i] !== "object")
                            throw TypeError(".bydfi.contract.DepthInfo.bids: object expected");
                        message.bids[i] = $root.bydfi.contract.DepthItem.fromObject(object.bids[i]);
                    }
                }
                if (object.version != null)
                    if ($util.Long)
                        (message.version = $util.Long.fromValue(object.version)).unsigned = false;
                    else if (typeof object.version === "string")
                        message.version = parseInt(object.version, 10);
                    else if (typeof object.version === "number")
                        message.version = object.version;
                    else if (typeof object.version === "object")
                        message.version = new $util.LongBits(object.version.low >>> 0, object.version.high >>> 0).toNumber();
                if (object.cts != null)
                    if ($util.Long)
                        (message.cts = $util.Long.fromValue(object.cts)).unsigned = false;
                    else if (typeof object.cts === "string")
                        message.cts = parseInt(object.cts, 10);
                    else if (typeof object.cts === "number")
                        message.cts = object.cts;
                    else if (typeof object.cts === "object")
                        message.cts = new $util.LongBits(object.cts.low >>> 0, object.cts.high >>> 0).toNumber();
                return message;
            };

            DepthInfo.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults) {
                    object.asks = [];
                    object.bids = [];
                }
                if (options.defaults) {
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.version = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.version = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.cts = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.cts = options.longs === String ? "0" : 0;
                }
                if (message.asks && message.asks.length) {
                    object.asks = [];
                    for (var j = 0; j < message.asks.length; ++j)
                        object.asks[j] = $root.bydfi.contract.DepthItem.toObject(message.asks[j], options);
                }
                if (message.bids && message.bids.length) {
                    object.bids = [];
                    for (var j = 0; j < message.bids.length; ++j)
                        object.bids[j] = $root.bydfi.contract.DepthItem.toObject(message.bids[j], options);
                }
                if (message.version != null && message.hasOwnProperty("version"))
                    if (typeof message.version === "number")
                        object.version = options.longs === String ? String(message.version) : message.version;
                    else
                        object.version = options.longs === String ? $util.Long.prototype.toString.call(message.version) : options.longs === Number ? new $util.LongBits(message.version.low >>> 0, message.version.high >>> 0).toNumber() : message.version;
                if (message.cts != null && message.hasOwnProperty("cts"))
                    if (typeof message.cts === "number")
                        object.cts = options.longs === String ? String(message.cts) : message.cts;
                    else
                        object.cts = options.longs === String ? $util.Long.prototype.toString.call(message.cts) : options.longs === Number ? new $util.LongBits(message.cts.low >>> 0, message.cts.high >>> 0).toNumber() : message.cts;
                return object;
            };

            DepthInfo.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return DepthInfo;
        })();

        contract.DepthItem = (function() {

            function DepthItem(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            DepthItem.prototype.price = "";
            DepthItem.prototype.vol = "";
            DepthItem.prototype.count = 0;

            DepthItem.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.DepthItem();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.price = reader.string();
                            break;
                        }
                    case 2: {
                            message.vol = reader.string();
                            break;
                        }
                    case 3: {
                            message.count = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            DepthItem.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.DepthItem)
                    return object;
                var message = new $root.bydfi.contract.DepthItem();
                if (object.price != null)
                    message.price = String(object.price);
                if (object.vol != null)
                    message.vol = String(object.vol);
                if (object.count != null)
                    message.count = object.count | 0;
                return message;
            };

            DepthItem.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.price = "";
                    object.vol = "";
                    object.count = 0;
                }
                if (message.price != null && message.hasOwnProperty("price"))
                    object.price = message.price;
                if (message.vol != null && message.hasOwnProperty("vol"))
                    object.vol = message.vol;
                if (message.count != null && message.hasOwnProperty("count"))
                    object.count = message.count;
                return object;
            };

            DepthItem.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return DepthItem;
        })();

        contract.DepthMerge = (function() {

            function DepthMerge(properties) {
                this.asks = [];
                this.bids = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            DepthMerge.prototype.asks = $util.emptyArray;
            DepthMerge.prototype.bids = $util.emptyArray;
            DepthMerge.prototype.beginVersion = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            DepthMerge.prototype.endVersion = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            DepthMerge.prototype.timestamp = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            DepthMerge.prototype.cts = $util.Long ? $util.Long.fromBits(0,0,false) : 0;

            DepthMerge.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.DepthMerge();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            if (!(message.asks && message.asks.length))
                                message.asks = [];
                            message.asks.push($root.bydfi.contract.DepthItem.decode(reader, reader.uint32()));
                            break;
                        }
                    case 2: {
                            if (!(message.bids && message.bids.length))
                                message.bids = [];
                            message.bids.push($root.bydfi.contract.DepthItem.decode(reader, reader.uint32()));
                            break;
                        }
                    case 3: {
                            message.beginVersion = reader.int64();
                            break;
                        }
                    case 4: {
                            message.endVersion = reader.int64();
                            break;
                        }
                    case 5: {
                            message.timestamp = reader.int64();
                            break;
                        }
                    case 6: {
                            message.cts = reader.int64();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            DepthMerge.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.DepthMerge)
                    return object;
                var message = new $root.bydfi.contract.DepthMerge();
                if (object.asks) {
                    if (!Array.isArray(object.asks))
                        throw TypeError(".bydfi.contract.DepthMerge.asks: array expected");
                    message.asks = [];
                    for (var i = 0; i < object.asks.length; ++i) {
                        if (typeof object.asks[i] !== "object")
                            throw TypeError(".bydfi.contract.DepthMerge.asks: object expected");
                        message.asks[i] = $root.bydfi.contract.DepthItem.fromObject(object.asks[i]);
                    }
                }
                if (object.bids) {
                    if (!Array.isArray(object.bids))
                        throw TypeError(".bydfi.contract.DepthMerge.bids: array expected");
                    message.bids = [];
                    for (var i = 0; i < object.bids.length; ++i) {
                        if (typeof object.bids[i] !== "object")
                            throw TypeError(".bydfi.contract.DepthMerge.bids: object expected");
                        message.bids[i] = $root.bydfi.contract.DepthItem.fromObject(object.bids[i]);
                    }
                }
                if (object.beginVersion != null)
                    if ($util.Long)
                        (message.beginVersion = $util.Long.fromValue(object.beginVersion)).unsigned = false;
                    else if (typeof object.beginVersion === "string")
                        message.beginVersion = parseInt(object.beginVersion, 10);
                    else if (typeof object.beginVersion === "number")
                        message.beginVersion = object.beginVersion;
                    else if (typeof object.beginVersion === "object")
                        message.beginVersion = new $util.LongBits(object.beginVersion.low >>> 0, object.beginVersion.high >>> 0).toNumber();
                if (object.endVersion != null)
                    if ($util.Long)
                        (message.endVersion = $util.Long.fromValue(object.endVersion)).unsigned = false;
                    else if (typeof object.endVersion === "string")
                        message.endVersion = parseInt(object.endVersion, 10);
                    else if (typeof object.endVersion === "number")
                        message.endVersion = object.endVersion;
                    else if (typeof object.endVersion === "object")
                        message.endVersion = new $util.LongBits(object.endVersion.low >>> 0, object.endVersion.high >>> 0).toNumber();
                if (object.timestamp != null)
                    if ($util.Long)
                        (message.timestamp = $util.Long.fromValue(object.timestamp)).unsigned = false;
                    else if (typeof object.timestamp === "string")
                        message.timestamp = parseInt(object.timestamp, 10);
                    else if (typeof object.timestamp === "number")
                        message.timestamp = object.timestamp;
                    else if (typeof object.timestamp === "object")
                        message.timestamp = new $util.LongBits(object.timestamp.low >>> 0, object.timestamp.high >>> 0).toNumber();
                if (object.cts != null)
                    if ($util.Long)
                        (message.cts = $util.Long.fromValue(object.cts)).unsigned = false;
                    else if (typeof object.cts === "string")
                        message.cts = parseInt(object.cts, 10);
                    else if (typeof object.cts === "number")
                        message.cts = object.cts;
                    else if (typeof object.cts === "object")
                        message.cts = new $util.LongBits(object.cts.low >>> 0, object.cts.high >>> 0).toNumber();
                return message;
            };

            DepthMerge.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults) {
                    object.asks = [];
                    object.bids = [];
                }
                if (options.defaults) {
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.beginVersion = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.beginVersion = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.endVersion = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.endVersion = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.timestamp = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.timestamp = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.cts = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.cts = options.longs === String ? "0" : 0;
                }
                if (message.asks && message.asks.length) {
                    object.asks = [];
                    for (var j = 0; j < message.asks.length; ++j)
                        object.asks[j] = $root.bydfi.contract.DepthItem.toObject(message.asks[j], options);
                }
                if (message.bids && message.bids.length) {
                    object.bids = [];
                    for (var j = 0; j < message.bids.length; ++j)
                        object.bids[j] = $root.bydfi.contract.DepthItem.toObject(message.bids[j], options);
                }
                if (message.beginVersion != null && message.hasOwnProperty("beginVersion"))
                    if (typeof message.beginVersion === "number")
                        object.beginVersion = options.longs === String ? String(message.beginVersion) : message.beginVersion;
                    else
                        object.beginVersion = options.longs === String ? $util.Long.prototype.toString.call(message.beginVersion) : options.longs === Number ? new $util.LongBits(message.beginVersion.low >>> 0, message.beginVersion.high >>> 0).toNumber() : message.beginVersion;
                if (message.endVersion != null && message.hasOwnProperty("endVersion"))
                    if (typeof message.endVersion === "number")
                        object.endVersion = options.longs === String ? String(message.endVersion) : message.endVersion;
                    else
                        object.endVersion = options.longs === String ? $util.Long.prototype.toString.call(message.endVersion) : options.longs === Number ? new $util.LongBits(message.endVersion.low >>> 0, message.endVersion.high >>> 0).toNumber() : message.endVersion;
                if (message.timestamp != null && message.hasOwnProperty("timestamp"))
                    if (typeof message.timestamp === "number")
                        object.timestamp = options.longs === String ? String(message.timestamp) : message.timestamp;
                    else
                        object.timestamp = options.longs === String ? $util.Long.prototype.toString.call(message.timestamp) : options.longs === Number ? new $util.LongBits(message.timestamp.low >>> 0, message.timestamp.high >>> 0).toNumber() : message.timestamp;
                if (message.cts != null && message.hasOwnProperty("cts"))
                    if (typeof message.cts === "number")
                        object.cts = options.longs === String ? String(message.cts) : message.cts;
                    else
                        object.cts = options.longs === String ? $util.Long.prototype.toString.call(message.cts) : options.longs === Number ? new $util.LongBits(message.cts.low >>> 0, message.cts.high >>> 0).toNumber() : message.cts;
                return object;
            };

            DepthMerge.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return DepthMerge;
        })();

        contract.DepthStepInfo = (function() {

            function DepthStepInfo(properties) {
                this.asks = [];
                this.bids = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            DepthStepInfo.prototype.asks = $util.emptyArray;
            DepthStepInfo.prototype.bids = $util.emptyArray;
            DepthStepInfo.prototype.version = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            DepthStepInfo.prototype.bidMarketLevelPrice = null;
            DepthStepInfo.prototype.askMarketLevelPrice = null;
            DepthStepInfo.prototype.ct = null;

            var $oneOfFields;

            Object.defineProperty(DepthStepInfo.prototype, "_bidMarketLevelPrice", {
                get: $util.oneOfGetter($oneOfFields = ["bidMarketLevelPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(DepthStepInfo.prototype, "_askMarketLevelPrice", {
                get: $util.oneOfGetter($oneOfFields = ["askMarketLevelPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(DepthStepInfo.prototype, "_ct", {
                get: $util.oneOfGetter($oneOfFields = ["ct"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            DepthStepInfo.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.DepthStepInfo();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            if (!(message.asks && message.asks.length))
                                message.asks = [];
                            message.asks.push($root.bydfi.contract.DepthItem.decode(reader, reader.uint32()));
                            break;
                        }
                    case 2: {
                            if (!(message.bids && message.bids.length))
                                message.bids = [];
                            message.bids.push($root.bydfi.contract.DepthItem.decode(reader, reader.uint32()));
                            break;
                        }
                    case 3: {
                            message.version = reader.int64();
                            break;
                        }
                    case 6: {
                            message.bidMarketLevelPrice = reader.string();
                            break;
                        }
                    case 7: {
                            message.askMarketLevelPrice = reader.string();
                            break;
                        }
                    case 8: {
                            message.ct = reader.int64();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            DepthStepInfo.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.DepthStepInfo)
                    return object;
                var message = new $root.bydfi.contract.DepthStepInfo();
                if (object.asks) {
                    if (!Array.isArray(object.asks))
                        throw TypeError(".bydfi.contract.DepthStepInfo.asks: array expected");
                    message.asks = [];
                    for (var i = 0; i < object.asks.length; ++i) {
                        if (typeof object.asks[i] !== "object")
                            throw TypeError(".bydfi.contract.DepthStepInfo.asks: object expected");
                        message.asks[i] = $root.bydfi.contract.DepthItem.fromObject(object.asks[i]);
                    }
                }
                if (object.bids) {
                    if (!Array.isArray(object.bids))
                        throw TypeError(".bydfi.contract.DepthStepInfo.bids: array expected");
                    message.bids = [];
                    for (var i = 0; i < object.bids.length; ++i) {
                        if (typeof object.bids[i] !== "object")
                            throw TypeError(".bydfi.contract.DepthStepInfo.bids: object expected");
                        message.bids[i] = $root.bydfi.contract.DepthItem.fromObject(object.bids[i]);
                    }
                }
                if (object.version != null)
                    if ($util.Long)
                        (message.version = $util.Long.fromValue(object.version)).unsigned = false;
                    else if (typeof object.version === "string")
                        message.version = parseInt(object.version, 10);
                    else if (typeof object.version === "number")
                        message.version = object.version;
                    else if (typeof object.version === "object")
                        message.version = new $util.LongBits(object.version.low >>> 0, object.version.high >>> 0).toNumber();
                if (object.bidMarketLevelPrice != null)
                    message.bidMarketLevelPrice = String(object.bidMarketLevelPrice);
                if (object.askMarketLevelPrice != null)
                    message.askMarketLevelPrice = String(object.askMarketLevelPrice);
                if (object.ct != null)
                    if ($util.Long)
                        (message.ct = $util.Long.fromValue(object.ct)).unsigned = false;
                    else if (typeof object.ct === "string")
                        message.ct = parseInt(object.ct, 10);
                    else if (typeof object.ct === "number")
                        message.ct = object.ct;
                    else if (typeof object.ct === "object")
                        message.ct = new $util.LongBits(object.ct.low >>> 0, object.ct.high >>> 0).toNumber();
                return message;
            };

            DepthStepInfo.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults) {
                    object.asks = [];
                    object.bids = [];
                }
                if (options.defaults)
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.version = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.version = options.longs === String ? "0" : 0;
                if (message.asks && message.asks.length) {
                    object.asks = [];
                    for (var j = 0; j < message.asks.length; ++j)
                        object.asks[j] = $root.bydfi.contract.DepthItem.toObject(message.asks[j], options);
                }
                if (message.bids && message.bids.length) {
                    object.bids = [];
                    for (var j = 0; j < message.bids.length; ++j)
                        object.bids[j] = $root.bydfi.contract.DepthItem.toObject(message.bids[j], options);
                }
                if (message.version != null && message.hasOwnProperty("version"))
                    if (typeof message.version === "number")
                        object.version = options.longs === String ? String(message.version) : message.version;
                    else
                        object.version = options.longs === String ? $util.Long.prototype.toString.call(message.version) : options.longs === Number ? new $util.LongBits(message.version.low >>> 0, message.version.high >>> 0).toNumber() : message.version;
                if (message.bidMarketLevelPrice != null && message.hasOwnProperty("bidMarketLevelPrice")) {
                    object.bidMarketLevelPrice = message.bidMarketLevelPrice;
                    if (options.oneofs)
                        object._bidMarketLevelPrice = "bidMarketLevelPrice";
                }
                if (message.askMarketLevelPrice != null && message.hasOwnProperty("askMarketLevelPrice")) {
                    object.askMarketLevelPrice = message.askMarketLevelPrice;
                    if (options.oneofs)
                        object._askMarketLevelPrice = "askMarketLevelPrice";
                }
                if (message.ct != null && message.hasOwnProperty("ct")) {
                    if (typeof message.ct === "number")
                        object.ct = options.longs === String ? String(message.ct) : message.ct;
                    else
                        object.ct = options.longs === String ? $util.Long.prototype.toString.call(message.ct) : options.longs === Number ? new $util.LongBits(message.ct.low >>> 0, message.ct.high >>> 0).toNumber() : message.ct;
                    if (options.oneofs)
                        object._ct = "ct";
                }
                return object;
            };

            DepthStepInfo.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return DepthStepInfo;
        })();

        contract.EighthAnniversaryPush = (function() {

            function EighthAnniversaryPush(properties) {
                this.taskList = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            EighthAnniversaryPush.prototype.contractUid = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            EighthAnniversaryPush.prototype.taskList = $util.emptyArray;

            EighthAnniversaryPush.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.EighthAnniversaryPush();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.contractUid = reader.int64();
                            break;
                        }
                    case 2: {
                            if (!(message.taskList && message.taskList.length))
                                message.taskList = [];
                            message.taskList.push($root.bydfi.contract.EighthAnniversaryTask.decode(reader, reader.uint32()));
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            EighthAnniversaryPush.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.EighthAnniversaryPush)
                    return object;
                var message = new $root.bydfi.contract.EighthAnniversaryPush();
                if (object.contractUid != null)
                    if ($util.Long)
                        (message.contractUid = $util.Long.fromValue(object.contractUid)).unsigned = false;
                    else if (typeof object.contractUid === "string")
                        message.contractUid = parseInt(object.contractUid, 10);
                    else if (typeof object.contractUid === "number")
                        message.contractUid = object.contractUid;
                    else if (typeof object.contractUid === "object")
                        message.contractUid = new $util.LongBits(object.contractUid.low >>> 0, object.contractUid.high >>> 0).toNumber();
                if (object.taskList) {
                    if (!Array.isArray(object.taskList))
                        throw TypeError(".bydfi.contract.EighthAnniversaryPush.taskList: array expected");
                    message.taskList = [];
                    for (var i = 0; i < object.taskList.length; ++i) {
                        if (typeof object.taskList[i] !== "object")
                            throw TypeError(".bydfi.contract.EighthAnniversaryPush.taskList: object expected");
                        message.taskList[i] = $root.bydfi.contract.EighthAnniversaryTask.fromObject(object.taskList[i]);
                    }
                }
                return message;
            };

            EighthAnniversaryPush.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults)
                    object.taskList = [];
                if (options.defaults)
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.contractUid = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.contractUid = options.longs === String ? "0" : 0;
                if (message.contractUid != null && message.hasOwnProperty("contractUid"))
                    if (typeof message.contractUid === "number")
                        object.contractUid = options.longs === String ? String(message.contractUid) : message.contractUid;
                    else
                        object.contractUid = options.longs === String ? $util.Long.prototype.toString.call(message.contractUid) : options.longs === Number ? new $util.LongBits(message.contractUid.low >>> 0, message.contractUid.high >>> 0).toNumber() : message.contractUid;
                if (message.taskList && message.taskList.length) {
                    object.taskList = [];
                    for (var j = 0; j < message.taskList.length; ++j)
                        object.taskList[j] = $root.bydfi.contract.EighthAnniversaryTask.toObject(message.taskList[j], options);
                }
                return object;
            };

            EighthAnniversaryPush.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return EighthAnniversaryPush;
        })();

        contract.EighthAnniversaryTask = (function() {

            function EighthAnniversaryTask(properties) {
                this.profits = [];
                this.rules = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            EighthAnniversaryTask.prototype.taskId = null;
            EighthAnniversaryTask.prototype.parTaskId = null;
            EighthAnniversaryTask.prototype.name = null;
            EighthAnniversaryTask.prototype.taskState = null;
            EighthAnniversaryTask.prototype.profits = $util.emptyArray;
            EighthAnniversaryTask.prototype.rules = $util.emptyArray;
            EighthAnniversaryTask.prototype.startTime = null;
            EighthAnniversaryTask.prototype.endTime = null;

            var $oneOfFields;

            Object.defineProperty(EighthAnniversaryTask.prototype, "_taskId", {
                get: $util.oneOfGetter($oneOfFields = ["taskId"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(EighthAnniversaryTask.prototype, "_parTaskId", {
                get: $util.oneOfGetter($oneOfFields = ["parTaskId"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(EighthAnniversaryTask.prototype, "_name", {
                get: $util.oneOfGetter($oneOfFields = ["name"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(EighthAnniversaryTask.prototype, "_taskState", {
                get: $util.oneOfGetter($oneOfFields = ["taskState"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(EighthAnniversaryTask.prototype, "_startTime", {
                get: $util.oneOfGetter($oneOfFields = ["startTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(EighthAnniversaryTask.prototype, "_endTime", {
                get: $util.oneOfGetter($oneOfFields = ["endTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            EighthAnniversaryTask.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.EighthAnniversaryTask();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.taskId = reader.int64();
                            break;
                        }
                    case 2: {
                            message.parTaskId = reader.int64();
                            break;
                        }
                    case 3: {
                            message.name = reader.string();
                            break;
                        }
                    case 4: {
                            message.taskState = reader.int32();
                            break;
                        }
                    case 5: {
                            if (!(message.profits && message.profits.length))
                                message.profits = [];
                            message.profits.push($root.bydfi.contract.EighthAnniversaryProfit.decode(reader, reader.uint32()));
                            break;
                        }
                    case 6: {
                            if (!(message.rules && message.rules.length))
                                message.rules = [];
                            message.rules.push($root.bydfi.contract.EighthAnniversaryRule.decode(reader, reader.uint32()));
                            break;
                        }
                    case 7: {
                            message.startTime = reader.int64();
                            break;
                        }
                    case 8: {
                            message.endTime = reader.int64();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            EighthAnniversaryTask.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.EighthAnniversaryTask)
                    return object;
                var message = new $root.bydfi.contract.EighthAnniversaryTask();
                if (object.taskId != null)
                    if ($util.Long)
                        (message.taskId = $util.Long.fromValue(object.taskId)).unsigned = false;
                    else if (typeof object.taskId === "string")
                        message.taskId = parseInt(object.taskId, 10);
                    else if (typeof object.taskId === "number")
                        message.taskId = object.taskId;
                    else if (typeof object.taskId === "object")
                        message.taskId = new $util.LongBits(object.taskId.low >>> 0, object.taskId.high >>> 0).toNumber();
                if (object.parTaskId != null)
                    if ($util.Long)
                        (message.parTaskId = $util.Long.fromValue(object.parTaskId)).unsigned = false;
                    else if (typeof object.parTaskId === "string")
                        message.parTaskId = parseInt(object.parTaskId, 10);
                    else if (typeof object.parTaskId === "number")
                        message.parTaskId = object.parTaskId;
                    else if (typeof object.parTaskId === "object")
                        message.parTaskId = new $util.LongBits(object.parTaskId.low >>> 0, object.parTaskId.high >>> 0).toNumber();
                if (object.name != null)
                    message.name = String(object.name);
                if (object.taskState != null)
                    message.taskState = object.taskState | 0;
                if (object.profits) {
                    if (!Array.isArray(object.profits))
                        throw TypeError(".bydfi.contract.EighthAnniversaryTask.profits: array expected");
                    message.profits = [];
                    for (var i = 0; i < object.profits.length; ++i) {
                        if (typeof object.profits[i] !== "object")
                            throw TypeError(".bydfi.contract.EighthAnniversaryTask.profits: object expected");
                        message.profits[i] = $root.bydfi.contract.EighthAnniversaryProfit.fromObject(object.profits[i]);
                    }
                }
                if (object.rules) {
                    if (!Array.isArray(object.rules))
                        throw TypeError(".bydfi.contract.EighthAnniversaryTask.rules: array expected");
                    message.rules = [];
                    for (var i = 0; i < object.rules.length; ++i) {
                        if (typeof object.rules[i] !== "object")
                            throw TypeError(".bydfi.contract.EighthAnniversaryTask.rules: object expected");
                        message.rules[i] = $root.bydfi.contract.EighthAnniversaryRule.fromObject(object.rules[i]);
                    }
                }
                if (object.startTime != null)
                    if ($util.Long)
                        (message.startTime = $util.Long.fromValue(object.startTime)).unsigned = false;
                    else if (typeof object.startTime === "string")
                        message.startTime = parseInt(object.startTime, 10);
                    else if (typeof object.startTime === "number")
                        message.startTime = object.startTime;
                    else if (typeof object.startTime === "object")
                        message.startTime = new $util.LongBits(object.startTime.low >>> 0, object.startTime.high >>> 0).toNumber();
                if (object.endTime != null)
                    if ($util.Long)
                        (message.endTime = $util.Long.fromValue(object.endTime)).unsigned = false;
                    else if (typeof object.endTime === "string")
                        message.endTime = parseInt(object.endTime, 10);
                    else if (typeof object.endTime === "number")
                        message.endTime = object.endTime;
                    else if (typeof object.endTime === "object")
                        message.endTime = new $util.LongBits(object.endTime.low >>> 0, object.endTime.high >>> 0).toNumber();
                return message;
            };

            EighthAnniversaryTask.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults) {
                    object.profits = [];
                    object.rules = [];
                }
                if (message.taskId != null && message.hasOwnProperty("taskId")) {
                    if (typeof message.taskId === "number")
                        object.taskId = options.longs === String ? String(message.taskId) : message.taskId;
                    else
                        object.taskId = options.longs === String ? $util.Long.prototype.toString.call(message.taskId) : options.longs === Number ? new $util.LongBits(message.taskId.low >>> 0, message.taskId.high >>> 0).toNumber() : message.taskId;
                    if (options.oneofs)
                        object._taskId = "taskId";
                }
                if (message.parTaskId != null && message.hasOwnProperty("parTaskId")) {
                    if (typeof message.parTaskId === "number")
                        object.parTaskId = options.longs === String ? String(message.parTaskId) : message.parTaskId;
                    else
                        object.parTaskId = options.longs === String ? $util.Long.prototype.toString.call(message.parTaskId) : options.longs === Number ? new $util.LongBits(message.parTaskId.low >>> 0, message.parTaskId.high >>> 0).toNumber() : message.parTaskId;
                    if (options.oneofs)
                        object._parTaskId = "parTaskId";
                }
                if (message.name != null && message.hasOwnProperty("name")) {
                    object.name = message.name;
                    if (options.oneofs)
                        object._name = "name";
                }
                if (message.taskState != null && message.hasOwnProperty("taskState")) {
                    object.taskState = message.taskState;
                    if (options.oneofs)
                        object._taskState = "taskState";
                }
                if (message.profits && message.profits.length) {
                    object.profits = [];
                    for (var j = 0; j < message.profits.length; ++j)
                        object.profits[j] = $root.bydfi.contract.EighthAnniversaryProfit.toObject(message.profits[j], options);
                }
                if (message.rules && message.rules.length) {
                    object.rules = [];
                    for (var j = 0; j < message.rules.length; ++j)
                        object.rules[j] = $root.bydfi.contract.EighthAnniversaryRule.toObject(message.rules[j], options);
                }
                if (message.startTime != null && message.hasOwnProperty("startTime")) {
                    if (typeof message.startTime === "number")
                        object.startTime = options.longs === String ? String(message.startTime) : message.startTime;
                    else
                        object.startTime = options.longs === String ? $util.Long.prototype.toString.call(message.startTime) : options.longs === Number ? new $util.LongBits(message.startTime.low >>> 0, message.startTime.high >>> 0).toNumber() : message.startTime;
                    if (options.oneofs)
                        object._startTime = "startTime";
                }
                if (message.endTime != null && message.hasOwnProperty("endTime")) {
                    if (typeof message.endTime === "number")
                        object.endTime = options.longs === String ? String(message.endTime) : message.endTime;
                    else
                        object.endTime = options.longs === String ? $util.Long.prototype.toString.call(message.endTime) : options.longs === Number ? new $util.LongBits(message.endTime.low >>> 0, message.endTime.high >>> 0).toNumber() : message.endTime;
                    if (options.oneofs)
                        object._endTime = "endTime";
                }
                return object;
            };

            EighthAnniversaryTask.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return EighthAnniversaryTask;
        })();

        contract.EighthAnniversaryProfit = (function() {

            function EighthAnniversaryProfit(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            EighthAnniversaryProfit.prototype.singleProfit = null;

            var $oneOfFields;

            Object.defineProperty(EighthAnniversaryProfit.prototype, "_singleProfit", {
                get: $util.oneOfGetter($oneOfFields = ["singleProfit"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            EighthAnniversaryProfit.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.EighthAnniversaryProfit();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.singleProfit = $root.bydfi.contract.EighthAnniversaryProfitConfig.decode(reader, reader.uint32());
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            EighthAnniversaryProfit.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.EighthAnniversaryProfit)
                    return object;
                var message = new $root.bydfi.contract.EighthAnniversaryProfit();
                if (object.singleProfit != null) {
                    if (typeof object.singleProfit !== "object")
                        throw TypeError(".bydfi.contract.EighthAnniversaryProfit.singleProfit: object expected");
                    message.singleProfit = $root.bydfi.contract.EighthAnniversaryProfitConfig.fromObject(object.singleProfit);
                }
                return message;
            };

            EighthAnniversaryProfit.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (message.singleProfit != null && message.hasOwnProperty("singleProfit")) {
                    object.singleProfit = $root.bydfi.contract.EighthAnniversaryProfitConfig.toObject(message.singleProfit, options);
                    if (options.oneofs)
                        object._singleProfit = "singleProfit";
                }
                return object;
            };

            EighthAnniversaryProfit.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return EighthAnniversaryProfit;
        })();

        contract.EighthAnniversaryRule = (function() {

            function EighthAnniversaryRule(properties) {
                this.currencyNames = [];
                this.currencyIds = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            EighthAnniversaryRule.prototype.target = null;
            EighthAnniversaryRule.prototype.ruleCurrentProgress = null;
            EighthAnniversaryRule.prototype.calculationMethod = null;
            EighthAnniversaryRule.prototype.currencyNames = $util.emptyArray;
            EighthAnniversaryRule.prototype.currencyIds = $util.emptyArray;

            var $oneOfFields;

            Object.defineProperty(EighthAnniversaryRule.prototype, "_target", {
                get: $util.oneOfGetter($oneOfFields = ["target"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(EighthAnniversaryRule.prototype, "_ruleCurrentProgress", {
                get: $util.oneOfGetter($oneOfFields = ["ruleCurrentProgress"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(EighthAnniversaryRule.prototype, "_calculationMethod", {
                get: $util.oneOfGetter($oneOfFields = ["calculationMethod"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            EighthAnniversaryRule.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.EighthAnniversaryRule();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.target = reader.string();
                            break;
                        }
                    case 2: {
                            message.ruleCurrentProgress = reader.string();
                            break;
                        }
                    case 3: {
                            message.calculationMethod = reader.string();
                            break;
                        }
                    case 4: {
                            if (!(message.currencyNames && message.currencyNames.length))
                                message.currencyNames = [];
                            message.currencyNames.push(reader.string());
                            break;
                        }
                    case 5: {
                            if (!(message.currencyIds && message.currencyIds.length))
                                message.currencyIds = [];
                            message.currencyIds.push(reader.string());
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            EighthAnniversaryRule.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.EighthAnniversaryRule)
                    return object;
                var message = new $root.bydfi.contract.EighthAnniversaryRule();
                if (object.target != null)
                    message.target = String(object.target);
                if (object.ruleCurrentProgress != null)
                    message.ruleCurrentProgress = String(object.ruleCurrentProgress);
                if (object.calculationMethod != null)
                    message.calculationMethod = String(object.calculationMethod);
                if (object.currencyNames) {
                    if (!Array.isArray(object.currencyNames))
                        throw TypeError(".bydfi.contract.EighthAnniversaryRule.currencyNames: array expected");
                    message.currencyNames = [];
                    for (var i = 0; i < object.currencyNames.length; ++i)
                        message.currencyNames[i] = String(object.currencyNames[i]);
                }
                if (object.currencyIds) {
                    if (!Array.isArray(object.currencyIds))
                        throw TypeError(".bydfi.contract.EighthAnniversaryRule.currencyIds: array expected");
                    message.currencyIds = [];
                    for (var i = 0; i < object.currencyIds.length; ++i)
                        message.currencyIds[i] = String(object.currencyIds[i]);
                }
                return message;
            };

            EighthAnniversaryRule.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults) {
                    object.currencyNames = [];
                    object.currencyIds = [];
                }
                if (message.target != null && message.hasOwnProperty("target")) {
                    object.target = message.target;
                    if (options.oneofs)
                        object._target = "target";
                }
                if (message.ruleCurrentProgress != null && message.hasOwnProperty("ruleCurrentProgress")) {
                    object.ruleCurrentProgress = message.ruleCurrentProgress;
                    if (options.oneofs)
                        object._ruleCurrentProgress = "ruleCurrentProgress";
                }
                if (message.calculationMethod != null && message.hasOwnProperty("calculationMethod")) {
                    object.calculationMethod = message.calculationMethod;
                    if (options.oneofs)
                        object._calculationMethod = "calculationMethod";
                }
                if (message.currencyNames && message.currencyNames.length) {
                    object.currencyNames = [];
                    for (var j = 0; j < message.currencyNames.length; ++j)
                        object.currencyNames[j] = message.currencyNames[j];
                }
                if (message.currencyIds && message.currencyIds.length) {
                    object.currencyIds = [];
                    for (var j = 0; j < message.currencyIds.length; ++j)
                        object.currencyIds[j] = message.currencyIds[j];
                }
                return object;
            };

            EighthAnniversaryRule.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return EighthAnniversaryRule;
        })();

        contract.EighthAnniversaryProfitConfig = (function() {

            function EighthAnniversaryProfitConfig(properties) {
                this.detail = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            EighthAnniversaryProfitConfig.prototype.detail = $util.emptyArray;

            EighthAnniversaryProfitConfig.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.EighthAnniversaryProfitConfig();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            if (!(message.detail && message.detail.length))
                                message.detail = [];
                            message.detail.push($root.bydfi.contract.EighthAnniversaryProfitConfigDetail.decode(reader, reader.uint32()));
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            EighthAnniversaryProfitConfig.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.EighthAnniversaryProfitConfig)
                    return object;
                var message = new $root.bydfi.contract.EighthAnniversaryProfitConfig();
                if (object.detail) {
                    if (!Array.isArray(object.detail))
                        throw TypeError(".bydfi.contract.EighthAnniversaryProfitConfig.detail: array expected");
                    message.detail = [];
                    for (var i = 0; i < object.detail.length; ++i) {
                        if (typeof object.detail[i] !== "object")
                            throw TypeError(".bydfi.contract.EighthAnniversaryProfitConfig.detail: object expected");
                        message.detail[i] = $root.bydfi.contract.EighthAnniversaryProfitConfigDetail.fromObject(object.detail[i]);
                    }
                }
                return message;
            };

            EighthAnniversaryProfitConfig.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults)
                    object.detail = [];
                if (message.detail && message.detail.length) {
                    object.detail = [];
                    for (var j = 0; j < message.detail.length; ++j)
                        object.detail[j] = $root.bydfi.contract.EighthAnniversaryProfitConfigDetail.toObject(message.detail[j], options);
                }
                return object;
            };

            EighthAnniversaryProfitConfig.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return EighthAnniversaryProfitConfig;
        })();

        contract.EighthAnniversaryProfitConfigDetail = (function() {

            function EighthAnniversaryProfitConfigDetail(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            EighthAnniversaryProfitConfigDetail.prototype.num = null;

            var $oneOfFields;

            Object.defineProperty(EighthAnniversaryProfitConfigDetail.prototype, "_num", {
                get: $util.oneOfGetter($oneOfFields = ["num"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            EighthAnniversaryProfitConfigDetail.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.EighthAnniversaryProfitConfigDetail();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.num = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            EighthAnniversaryProfitConfigDetail.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.EighthAnniversaryProfitConfigDetail)
                    return object;
                var message = new $root.bydfi.contract.EighthAnniversaryProfitConfigDetail();
                if (object.num != null)
                    message.num = String(object.num);
                return message;
            };

            EighthAnniversaryProfitConfigDetail.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (message.num != null && message.hasOwnProperty("num")) {
                    object.num = message.num;
                    if (options.oneofs)
                        object._num = "num";
                }
                return object;
            };

            EighthAnniversaryProfitConfigDetail.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return EighthAnniversaryProfitConfigDetail;
        })();

        contract.EventContract = (function() {

            function EventContract(properties) {
                this.cycleConfigMap = {};
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            EventContract.prototype.contractId = 0;
            EventContract.prototype.symbol = "";
            EventContract.prototype.baseCoin = "";
            EventContract.prototype.quoteCoin = "";
            EventContract.prototype.baseCoinName = "";
            EventContract.prototype.quoteCoinName = "";
            EventContract.prototype.settleCoin = "";
            EventContract.prototype.baseCoinIconUrl = "";
            EventContract.prototype.investMinAmount = "";
            EventContract.prototype.investMaxAmount = "";
            EventContract.prototype.sort = 0;
            EventContract.prototype.cycleConfigMap = $util.emptyObject;
            EventContract.prototype.state = "";
            EventContract.prototype.amountScale = 0;
            EventContract.prototype.payRateScale = 0;
            EventContract.prototype.indexPriceScale = 0;
            EventContract.prototype.availableScale = 0;
            EventContract.prototype.type = null;

            var $oneOfFields;

            Object.defineProperty(EventContract.prototype, "_type", {
                get: $util.oneOfGetter($oneOfFields = ["type"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            EventContract.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.EventContract(), key, value;
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.contractId = reader.int32();
                            break;
                        }
                    case 2: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 3: {
                            message.baseCoin = reader.string();
                            break;
                        }
                    case 4: {
                            message.quoteCoin = reader.string();
                            break;
                        }
                    case 5: {
                            message.baseCoinName = reader.string();
                            break;
                        }
                    case 6: {
                            message.quoteCoinName = reader.string();
                            break;
                        }
                    case 7: {
                            message.settleCoin = reader.string();
                            break;
                        }
                    case 8: {
                            message.baseCoinIconUrl = reader.string();
                            break;
                        }
                    case 9: {
                            message.investMinAmount = reader.string();
                            break;
                        }
                    case 10: {
                            message.investMaxAmount = reader.string();
                            break;
                        }
                    case 11: {
                            message.sort = reader.int32();
                            break;
                        }
                    case 12: {
                            if (message.cycleConfigMap === $util.emptyObject)
                                message.cycleConfigMap = {};
                            var end2 = reader.uint32() + reader.pos;
                            key = "";
                            value = null;
                            while (reader.pos < end2) {
                                var tag2 = reader.uint32();
                                switch (tag2 >>> 3) {
                                case 1:
                                    key = reader.string();
                                    break;
                                case 2:
                                    value = $root.bydfi.contract.CycleConfigList.decode(reader, reader.uint32());
                                    break;
                                default:
                                    reader.skipType(tag2 & 7);
                                    break;
                                }
                            }
                            message.cycleConfigMap[key] = value;
                            break;
                        }
                    case 13: {
                            message.state = reader.string();
                            break;
                        }
                    case 14: {
                            message.amountScale = reader.int32();
                            break;
                        }
                    case 15: {
                            message.payRateScale = reader.int32();
                            break;
                        }
                    case 16: {
                            message.indexPriceScale = reader.int32();
                            break;
                        }
                    case 17: {
                            message.availableScale = reader.int32();
                            break;
                        }
                    case 18: {
                            message.type = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            EventContract.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.EventContract)
                    return object;
                var message = new $root.bydfi.contract.EventContract();
                if (object.contractId != null)
                    message.contractId = object.contractId | 0;
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.baseCoin != null)
                    message.baseCoin = String(object.baseCoin);
                if (object.quoteCoin != null)
                    message.quoteCoin = String(object.quoteCoin);
                if (object.baseCoinName != null)
                    message.baseCoinName = String(object.baseCoinName);
                if (object.quoteCoinName != null)
                    message.quoteCoinName = String(object.quoteCoinName);
                if (object.settleCoin != null)
                    message.settleCoin = String(object.settleCoin);
                if (object.baseCoinIconUrl != null)
                    message.baseCoinIconUrl = String(object.baseCoinIconUrl);
                if (object.investMinAmount != null)
                    message.investMinAmount = String(object.investMinAmount);
                if (object.investMaxAmount != null)
                    message.investMaxAmount = String(object.investMaxAmount);
                if (object.sort != null)
                    message.sort = object.sort | 0;
                if (object.cycleConfigMap) {
                    if (typeof object.cycleConfigMap !== "object")
                        throw TypeError(".bydfi.contract.EventContract.cycleConfigMap: object expected");
                    message.cycleConfigMap = {};
                    for (var keys = Object.keys(object.cycleConfigMap), i = 0; i < keys.length; ++i) {
                        if (typeof object.cycleConfigMap[keys[i]] !== "object")
                            throw TypeError(".bydfi.contract.EventContract.cycleConfigMap: object expected");
                        message.cycleConfigMap[keys[i]] = $root.bydfi.contract.CycleConfigList.fromObject(object.cycleConfigMap[keys[i]]);
                    }
                }
                if (object.state != null)
                    message.state = String(object.state);
                if (object.amountScale != null)
                    message.amountScale = object.amountScale | 0;
                if (object.payRateScale != null)
                    message.payRateScale = object.payRateScale | 0;
                if (object.indexPriceScale != null)
                    message.indexPriceScale = object.indexPriceScale | 0;
                if (object.availableScale != null)
                    message.availableScale = object.availableScale | 0;
                if (object.type != null)
                    message.type = object.type | 0;
                return message;
            };

            EventContract.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.objects || options.defaults)
                    object.cycleConfigMap = {};
                if (options.defaults) {
                    object.contractId = 0;
                    object.symbol = "";
                    object.baseCoin = "";
                    object.quoteCoin = "";
                    object.baseCoinName = "";
                    object.quoteCoinName = "";
                    object.settleCoin = "";
                    object.baseCoinIconUrl = "";
                    object.investMinAmount = "";
                    object.investMaxAmount = "";
                    object.sort = 0;
                    object.state = "";
                    object.amountScale = 0;
                    object.payRateScale = 0;
                    object.indexPriceScale = 0;
                    object.availableScale = 0;
                }
                if (message.contractId != null && message.hasOwnProperty("contractId"))
                    object.contractId = message.contractId;
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.baseCoin != null && message.hasOwnProperty("baseCoin"))
                    object.baseCoin = message.baseCoin;
                if (message.quoteCoin != null && message.hasOwnProperty("quoteCoin"))
                    object.quoteCoin = message.quoteCoin;
                if (message.baseCoinName != null && message.hasOwnProperty("baseCoinName"))
                    object.baseCoinName = message.baseCoinName;
                if (message.quoteCoinName != null && message.hasOwnProperty("quoteCoinName"))
                    object.quoteCoinName = message.quoteCoinName;
                if (message.settleCoin != null && message.hasOwnProperty("settleCoin"))
                    object.settleCoin = message.settleCoin;
                if (message.baseCoinIconUrl != null && message.hasOwnProperty("baseCoinIconUrl"))
                    object.baseCoinIconUrl = message.baseCoinIconUrl;
                if (message.investMinAmount != null && message.hasOwnProperty("investMinAmount"))
                    object.investMinAmount = message.investMinAmount;
                if (message.investMaxAmount != null && message.hasOwnProperty("investMaxAmount"))
                    object.investMaxAmount = message.investMaxAmount;
                if (message.sort != null && message.hasOwnProperty("sort"))
                    object.sort = message.sort;
                var keys2;
                if (message.cycleConfigMap && (keys2 = Object.keys(message.cycleConfigMap)).length) {
                    object.cycleConfigMap = {};
                    for (var j = 0; j < keys2.length; ++j)
                        object.cycleConfigMap[keys2[j]] = $root.bydfi.contract.CycleConfigList.toObject(message.cycleConfigMap[keys2[j]], options);
                }
                if (message.state != null && message.hasOwnProperty("state"))
                    object.state = message.state;
                if (message.amountScale != null && message.hasOwnProperty("amountScale"))
                    object.amountScale = message.amountScale;
                if (message.payRateScale != null && message.hasOwnProperty("payRateScale"))
                    object.payRateScale = message.payRateScale;
                if (message.indexPriceScale != null && message.hasOwnProperty("indexPriceScale"))
                    object.indexPriceScale = message.indexPriceScale;
                if (message.availableScale != null && message.hasOwnProperty("availableScale"))
                    object.availableScale = message.availableScale;
                if (message.type != null && message.hasOwnProperty("type")) {
                    object.type = message.type;
                    if (options.oneofs)
                        object._type = "type";
                }
                return object;
            };

            EventContract.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return EventContract;
        })();

        contract.EventContractPositionChange = (function() {

            function EventContractPositionChange(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            EventContractPositionChange.prototype.positionId = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            EventContractPositionChange.prototype.symbol = "";
            EventContractPositionChange.prototype.side = "";
            EventContractPositionChange.prototype.payRate = "";
            EventContractPositionChange.prototype.amount = "";
            EventContractPositionChange.prototype.openPrice = "";
            EventContractPositionChange.prototype.closePrice = "";
            EventContractPositionChange.prototype.rewardAmount = "";
            EventContractPositionChange.prototype.rewardAmountUsdt = "";
            EventContractPositionChange.prototype.state = "";
            EventContractPositionChange.prototype.closeResult = null;
            EventContractPositionChange.prototype.createTime = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            EventContractPositionChange.prototype.closeTime = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            EventContractPositionChange.prototype.pnlAmount = "";

            var $oneOfFields;

            Object.defineProperty(EventContractPositionChange.prototype, "_closeResult", {
                get: $util.oneOfGetter($oneOfFields = ["closeResult"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            EventContractPositionChange.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.EventContractPositionChange();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.positionId = reader.int64();
                            break;
                        }
                    case 2: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 3: {
                            message.side = reader.string();
                            break;
                        }
                    case 4: {
                            message.payRate = reader.string();
                            break;
                        }
                    case 5: {
                            message.amount = reader.string();
                            break;
                        }
                    case 6: {
                            message.openPrice = reader.string();
                            break;
                        }
                    case 7: {
                            message.closePrice = reader.string();
                            break;
                        }
                    case 8: {
                            message.rewardAmount = reader.string();
                            break;
                        }
                    case 9: {
                            message.rewardAmountUsdt = reader.string();
                            break;
                        }
                    case 10: {
                            message.state = reader.string();
                            break;
                        }
                    case 11: {
                            message.closeResult = reader.string();
                            break;
                        }
                    case 12: {
                            message.createTime = reader.int64();
                            break;
                        }
                    case 13: {
                            message.closeTime = reader.int64();
                            break;
                        }
                    case 14: {
                            message.pnlAmount = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            EventContractPositionChange.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.EventContractPositionChange)
                    return object;
                var message = new $root.bydfi.contract.EventContractPositionChange();
                if (object.positionId != null)
                    if ($util.Long)
                        (message.positionId = $util.Long.fromValue(object.positionId)).unsigned = false;
                    else if (typeof object.positionId === "string")
                        message.positionId = parseInt(object.positionId, 10);
                    else if (typeof object.positionId === "number")
                        message.positionId = object.positionId;
                    else if (typeof object.positionId === "object")
                        message.positionId = new $util.LongBits(object.positionId.low >>> 0, object.positionId.high >>> 0).toNumber();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.side != null)
                    message.side = String(object.side);
                if (object.payRate != null)
                    message.payRate = String(object.payRate);
                if (object.amount != null)
                    message.amount = String(object.amount);
                if (object.openPrice != null)
                    message.openPrice = String(object.openPrice);
                if (object.closePrice != null)
                    message.closePrice = String(object.closePrice);
                if (object.rewardAmount != null)
                    message.rewardAmount = String(object.rewardAmount);
                if (object.rewardAmountUsdt != null)
                    message.rewardAmountUsdt = String(object.rewardAmountUsdt);
                if (object.state != null)
                    message.state = String(object.state);
                if (object.closeResult != null)
                    message.closeResult = String(object.closeResult);
                if (object.createTime != null)
                    if ($util.Long)
                        (message.createTime = $util.Long.fromValue(object.createTime)).unsigned = false;
                    else if (typeof object.createTime === "string")
                        message.createTime = parseInt(object.createTime, 10);
                    else if (typeof object.createTime === "number")
                        message.createTime = object.createTime;
                    else if (typeof object.createTime === "object")
                        message.createTime = new $util.LongBits(object.createTime.low >>> 0, object.createTime.high >>> 0).toNumber();
                if (object.closeTime != null)
                    if ($util.Long)
                        (message.closeTime = $util.Long.fromValue(object.closeTime)).unsigned = false;
                    else if (typeof object.closeTime === "string")
                        message.closeTime = parseInt(object.closeTime, 10);
                    else if (typeof object.closeTime === "number")
                        message.closeTime = object.closeTime;
                    else if (typeof object.closeTime === "object")
                        message.closeTime = new $util.LongBits(object.closeTime.low >>> 0, object.closeTime.high >>> 0).toNumber();
                if (object.pnlAmount != null)
                    message.pnlAmount = String(object.pnlAmount);
                return message;
            };

            EventContractPositionChange.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.positionId = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.positionId = options.longs === String ? "0" : 0;
                    object.symbol = "";
                    object.side = "";
                    object.payRate = "";
                    object.amount = "";
                    object.openPrice = "";
                    object.closePrice = "";
                    object.rewardAmount = "";
                    object.rewardAmountUsdt = "";
                    object.state = "";
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.createTime = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.createTime = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.closeTime = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.closeTime = options.longs === String ? "0" : 0;
                    object.pnlAmount = "";
                }
                if (message.positionId != null && message.hasOwnProperty("positionId"))
                    if (typeof message.positionId === "number")
                        object.positionId = options.longs === String ? String(message.positionId) : message.positionId;
                    else
                        object.positionId = options.longs === String ? $util.Long.prototype.toString.call(message.positionId) : options.longs === Number ? new $util.LongBits(message.positionId.low >>> 0, message.positionId.high >>> 0).toNumber() : message.positionId;
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.side != null && message.hasOwnProperty("side"))
                    object.side = message.side;
                if (message.payRate != null && message.hasOwnProperty("payRate"))
                    object.payRate = message.payRate;
                if (message.amount != null && message.hasOwnProperty("amount"))
                    object.amount = message.amount;
                if (message.openPrice != null && message.hasOwnProperty("openPrice"))
                    object.openPrice = message.openPrice;
                if (message.closePrice != null && message.hasOwnProperty("closePrice"))
                    object.closePrice = message.closePrice;
                if (message.rewardAmount != null && message.hasOwnProperty("rewardAmount"))
                    object.rewardAmount = message.rewardAmount;
                if (message.rewardAmountUsdt != null && message.hasOwnProperty("rewardAmountUsdt"))
                    object.rewardAmountUsdt = message.rewardAmountUsdt;
                if (message.state != null && message.hasOwnProperty("state"))
                    object.state = message.state;
                if (message.closeResult != null && message.hasOwnProperty("closeResult")) {
                    object.closeResult = message.closeResult;
                    if (options.oneofs)
                        object._closeResult = "closeResult";
                }
                if (message.createTime != null && message.hasOwnProperty("createTime"))
                    if (typeof message.createTime === "number")
                        object.createTime = options.longs === String ? String(message.createTime) : message.createTime;
                    else
                        object.createTime = options.longs === String ? $util.Long.prototype.toString.call(message.createTime) : options.longs === Number ? new $util.LongBits(message.createTime.low >>> 0, message.createTime.high >>> 0).toNumber() : message.createTime;
                if (message.closeTime != null && message.hasOwnProperty("closeTime"))
                    if (typeof message.closeTime === "number")
                        object.closeTime = options.longs === String ? String(message.closeTime) : message.closeTime;
                    else
                        object.closeTime = options.longs === String ? $util.Long.prototype.toString.call(message.closeTime) : options.longs === Number ? new $util.LongBits(message.closeTime.low >>> 0, message.closeTime.high >>> 0).toNumber() : message.closeTime;
                if (message.pnlAmount != null && message.hasOwnProperty("pnlAmount"))
                    object.pnlAmount = message.pnlAmount;
                return object;
            };

            EventContractPositionChange.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return EventContractPositionChange;
        })();

        contract.ExternalDepth = (function() {

            function ExternalDepth(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            ExternalDepth.prototype.price = "";
            ExternalDepth.prototype.vol = "";

            ExternalDepth.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.ExternalDepth();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.price = reader.string();
                            break;
                        }
                    case 2: {
                            message.vol = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            ExternalDepth.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.ExternalDepth)
                    return object;
                var message = new $root.bydfi.contract.ExternalDepth();
                if (object.price != null)
                    message.price = String(object.price);
                if (object.vol != null)
                    message.vol = String(object.vol);
                return message;
            };

            ExternalDepth.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.price = "";
                    object.vol = "";
                }
                if (message.price != null && message.hasOwnProperty("price"))
                    object.price = message.price;
                if (message.vol != null && message.hasOwnProperty("vol"))
                    object.vol = message.vol;
                return object;
            };

            ExternalDepth.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return ExternalDepth;
        })();

        contract.FairPrice = (function() {

            function FairPrice(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            FairPrice.prototype.symbol = "";
            FairPrice.prototype.price = "";

            FairPrice.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.FairPrice();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.price = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            FairPrice.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.FairPrice)
                    return object;
                var message = new $root.bydfi.contract.FairPrice();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.price != null)
                    message.price = String(object.price);
                return message;
            };

            FairPrice.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.price = "";
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.price != null && message.hasOwnProperty("price"))
                    object.price = message.price;
                return object;
            };

            FairPrice.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return FairPrice;
        })();

        contract.FundingRate = (function() {

            function FundingRate(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            FundingRate.prototype.symbol = "";
            FundingRate.prototype.rate = "";
            FundingRate.prototype.nextSettleTime = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            FundingRate.prototype.fundingType = $util.Long ? $util.Long.fromBits(0,0,false) : 0;

            FundingRate.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.FundingRate();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.rate = reader.string();
                            break;
                        }
                    case 3: {
                            message.nextSettleTime = reader.int64();
                            break;
                        }
                    case 4: {
                            message.fundingType = reader.int64();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            FundingRate.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.FundingRate)
                    return object;
                var message = new $root.bydfi.contract.FundingRate();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.rate != null)
                    message.rate = String(object.rate);
                if (object.nextSettleTime != null)
                    if ($util.Long)
                        (message.nextSettleTime = $util.Long.fromValue(object.nextSettleTime)).unsigned = false;
                    else if (typeof object.nextSettleTime === "string")
                        message.nextSettleTime = parseInt(object.nextSettleTime, 10);
                    else if (typeof object.nextSettleTime === "number")
                        message.nextSettleTime = object.nextSettleTime;
                    else if (typeof object.nextSettleTime === "object")
                        message.nextSettleTime = new $util.LongBits(object.nextSettleTime.low >>> 0, object.nextSettleTime.high >>> 0).toNumber();
                if (object.fundingType != null)
                    if ($util.Long)
                        (message.fundingType = $util.Long.fromValue(object.fundingType)).unsigned = false;
                    else if (typeof object.fundingType === "string")
                        message.fundingType = parseInt(object.fundingType, 10);
                    else if (typeof object.fundingType === "number")
                        message.fundingType = object.fundingType;
                    else if (typeof object.fundingType === "object")
                        message.fundingType = new $util.LongBits(object.fundingType.low >>> 0, object.fundingType.high >>> 0).toNumber();
                return message;
            };

            FundingRate.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.rate = "";
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.nextSettleTime = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.nextSettleTime = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.fundingType = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.fundingType = options.longs === String ? "0" : 0;
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.rate != null && message.hasOwnProperty("rate"))
                    object.rate = message.rate;
                if (message.nextSettleTime != null && message.hasOwnProperty("nextSettleTime"))
                    if (typeof message.nextSettleTime === "number")
                        object.nextSettleTime = options.longs === String ? String(message.nextSettleTime) : message.nextSettleTime;
                    else
                        object.nextSettleTime = options.longs === String ? $util.Long.prototype.toString.call(message.nextSettleTime) : options.longs === Number ? new $util.LongBits(message.nextSettleTime.low >>> 0, message.nextSettleTime.high >>> 0).toNumber() : message.nextSettleTime;
                if (message.fundingType != null && message.hasOwnProperty("fundingType"))
                    if (typeof message.fundingType === "number")
                        object.fundingType = options.longs === String ? String(message.fundingType) : message.fundingType;
                    else
                        object.fundingType = options.longs === String ? $util.Long.prototype.toString.call(message.fundingType) : options.longs === Number ? new $util.LongBits(message.fundingType.low >>> 0, message.fundingType.high >>> 0).toNumber() : message.fundingType;
                return object;
            };

            FundingRate.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return FundingRate;
        })();

        contract.GridContractRiskInfo = (function() {

            function GridContractRiskInfo(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            GridContractRiskInfo.prototype.longRiskInfo = null;
            GridContractRiskInfo.prototype.shortRiskInfo = null;

            GridContractRiskInfo.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.GridContractRiskInfo();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.longRiskInfo = $root.bydfi.contract.RiskLimit.decode(reader, reader.uint32());
                            break;
                        }
                    case 2: {
                            message.shortRiskInfo = $root.bydfi.contract.RiskLimit.decode(reader, reader.uint32());
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            GridContractRiskInfo.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.GridContractRiskInfo)
                    return object;
                var message = new $root.bydfi.contract.GridContractRiskInfo();
                if (object.longRiskInfo != null) {
                    if (typeof object.longRiskInfo !== "object")
                        throw TypeError(".bydfi.contract.GridContractRiskInfo.longRiskInfo: object expected");
                    message.longRiskInfo = $root.bydfi.contract.RiskLimit.fromObject(object.longRiskInfo);
                }
                if (object.shortRiskInfo != null) {
                    if (typeof object.shortRiskInfo !== "object")
                        throw TypeError(".bydfi.contract.GridContractRiskInfo.shortRiskInfo: object expected");
                    message.shortRiskInfo = $root.bydfi.contract.RiskLimit.fromObject(object.shortRiskInfo);
                }
                return message;
            };

            GridContractRiskInfo.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.longRiskInfo = null;
                    object.shortRiskInfo = null;
                }
                if (message.longRiskInfo != null && message.hasOwnProperty("longRiskInfo"))
                    object.longRiskInfo = $root.bydfi.contract.RiskLimit.toObject(message.longRiskInfo, options);
                if (message.shortRiskInfo != null && message.hasOwnProperty("shortRiskInfo"))
                    object.shortRiskInfo = $root.bydfi.contract.RiskLimit.toObject(message.shortRiskInfo, options);
                return object;
            };

            GridContractRiskInfo.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return GridContractRiskInfo;
        })();

        contract.GridAssetTransferResult = (function() {

            function GridAssetTransferResult(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            GridAssetTransferResult.prototype.robotId = 0;
            GridAssetTransferResult.prototype.status = 0;
            GridAssetTransferResult.prototype.type = 0;
            GridAssetTransferResult.prototype.amount = "";
            GridAssetTransferResult.prototype.currency = "";

            GridAssetTransferResult.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.GridAssetTransferResult();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.robotId = reader.int32();
                            break;
                        }
                    case 2: {
                            message.status = reader.int32();
                            break;
                        }
                    case 3: {
                            message.type = reader.int32();
                            break;
                        }
                    case 4: {
                            message.amount = reader.string();
                            break;
                        }
                    case 5: {
                            message.currency = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            GridAssetTransferResult.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.GridAssetTransferResult)
                    return object;
                var message = new $root.bydfi.contract.GridAssetTransferResult();
                if (object.robotId != null)
                    message.robotId = object.robotId | 0;
                if (object.status != null)
                    message.status = object.status | 0;
                if (object.type != null)
                    message.type = object.type | 0;
                if (object.amount != null)
                    message.amount = String(object.amount);
                if (object.currency != null)
                    message.currency = String(object.currency);
                return message;
            };

            GridAssetTransferResult.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.robotId = 0;
                    object.status = 0;
                    object.type = 0;
                    object.amount = "";
                    object.currency = "";
                }
                if (message.robotId != null && message.hasOwnProperty("robotId"))
                    object.robotId = message.robotId;
                if (message.status != null && message.hasOwnProperty("status"))
                    object.status = message.status;
                if (message.type != null && message.hasOwnProperty("type"))
                    object.type = message.type;
                if (message.amount != null && message.hasOwnProperty("amount"))
                    object.amount = message.amount;
                if (message.currency != null && message.hasOwnProperty("currency"))
                    object.currency = message.currency;
                return object;
            };

            GridAssetTransferResult.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return GridAssetTransferResult;
        })();

        contract.GridContract = (function() {

            function GridContract(properties) {
                this.leverageFeeRates = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            GridContract.prototype.symbol = "";
            GridContract.prototype.maxLeverage = 0;
            GridContract.prototype.gridQuantityLimit = 0;
            GridContract.prototype.priceBottomPercentage = "";
            GridContract.prototype.priceTopPercentage = "";
            GridContract.prototype.minProfitSpread = "";
            GridContract.prototype.amountScale = 0;
            GridContract.prototype.baseCoin = "";
            GridContract.prototype.baseCoinName = "";
            GridContract.prototype.baseCoinIconUrl = "";
            GridContract.prototype.quoteCoin = "";
            GridContract.prototype.quoteCoinName = "";
            GridContract.prototype.settleCoin = "";
            GridContract.prototype.state = 0;
            GridContract.prototype.isReverse = false;
            GridContract.prototype.contractSize = "";
            GridContract.prototype.takerFeeRate = "";
            GridContract.prototype.maintenanceMarginRate = "";
            GridContract.prototype.priceScale = 0;
            GridContract.prototype.minVol = "";
            GridContract.prototype.volUnit = "";
            GridContract.prototype.priceUnit = "";
            GridContract.prototype.riskInfo = null;
            GridContract.prototype.isDelete = 0;
            GridContract.prototype.liquidationFeeRate = "";
            GridContract.prototype.feeRateMode = 0;
            GridContract.prototype.leverageFeeRates = $util.emptyArray;
            GridContract.prototype.contractId = 0;

            GridContract.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.GridContract();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.maxLeverage = reader.int32();
                            break;
                        }
                    case 3: {
                            message.gridQuantityLimit = reader.int32();
                            break;
                        }
                    case 4: {
                            message.priceBottomPercentage = reader.string();
                            break;
                        }
                    case 5: {
                            message.priceTopPercentage = reader.string();
                            break;
                        }
                    case 6: {
                            message.minProfitSpread = reader.string();
                            break;
                        }
                    case 7: {
                            message.amountScale = reader.int32();
                            break;
                        }
                    case 8: {
                            message.baseCoin = reader.string();
                            break;
                        }
                    case 9: {
                            message.baseCoinName = reader.string();
                            break;
                        }
                    case 10: {
                            message.baseCoinIconUrl = reader.string();
                            break;
                        }
                    case 11: {
                            message.quoteCoin = reader.string();
                            break;
                        }
                    case 12: {
                            message.quoteCoinName = reader.string();
                            break;
                        }
                    case 13: {
                            message.settleCoin = reader.string();
                            break;
                        }
                    case 14: {
                            message.state = reader.int32();
                            break;
                        }
                    case 15: {
                            message.isReverse = reader.bool();
                            break;
                        }
                    case 16: {
                            message.contractSize = reader.string();
                            break;
                        }
                    case 17: {
                            message.takerFeeRate = reader.string();
                            break;
                        }
                    case 18: {
                            message.maintenanceMarginRate = reader.string();
                            break;
                        }
                    case 19: {
                            message.priceScale = reader.int32();
                            break;
                        }
                    case 20: {
                            message.minVol = reader.string();
                            break;
                        }
                    case 21: {
                            message.volUnit = reader.string();
                            break;
                        }
                    case 22: {
                            message.priceUnit = reader.string();
                            break;
                        }
                    case 23: {
                            message.riskInfo = $root.bydfi.contract.GridContractRiskInfo.decode(reader, reader.uint32());
                            break;
                        }
                    case 24: {
                            message.isDelete = reader.int32();
                            break;
                        }
                    case 25: {
                            message.liquidationFeeRate = reader.string();
                            break;
                        }
                    case 26: {
                            message.feeRateMode = reader.int32();
                            break;
                        }
                    case 27: {
                            if (!(message.leverageFeeRates && message.leverageFeeRates.length))
                                message.leverageFeeRates = [];
                            message.leverageFeeRates.push($root.bydfi.contract.ContractFeeRate.decode(reader, reader.uint32()));
                            break;
                        }
                    case 28: {
                            message.contractId = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            GridContract.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.GridContract)
                    return object;
                var message = new $root.bydfi.contract.GridContract();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.maxLeverage != null)
                    message.maxLeverage = object.maxLeverage | 0;
                if (object.gridQuantityLimit != null)
                    message.gridQuantityLimit = object.gridQuantityLimit | 0;
                if (object.priceBottomPercentage != null)
                    message.priceBottomPercentage = String(object.priceBottomPercentage);
                if (object.priceTopPercentage != null)
                    message.priceTopPercentage = String(object.priceTopPercentage);
                if (object.minProfitSpread != null)
                    message.minProfitSpread = String(object.minProfitSpread);
                if (object.amountScale != null)
                    message.amountScale = object.amountScale | 0;
                if (object.baseCoin != null)
                    message.baseCoin = String(object.baseCoin);
                if (object.baseCoinName != null)
                    message.baseCoinName = String(object.baseCoinName);
                if (object.baseCoinIconUrl != null)
                    message.baseCoinIconUrl = String(object.baseCoinIconUrl);
                if (object.quoteCoin != null)
                    message.quoteCoin = String(object.quoteCoin);
                if (object.quoteCoinName != null)
                    message.quoteCoinName = String(object.quoteCoinName);
                if (object.settleCoin != null)
                    message.settleCoin = String(object.settleCoin);
                if (object.state != null)
                    message.state = object.state | 0;
                if (object.isReverse != null)
                    message.isReverse = Boolean(object.isReverse);
                if (object.contractSize != null)
                    message.contractSize = String(object.contractSize);
                if (object.takerFeeRate != null)
                    message.takerFeeRate = String(object.takerFeeRate);
                if (object.maintenanceMarginRate != null)
                    message.maintenanceMarginRate = String(object.maintenanceMarginRate);
                if (object.priceScale != null)
                    message.priceScale = object.priceScale | 0;
                if (object.minVol != null)
                    message.minVol = String(object.minVol);
                if (object.volUnit != null)
                    message.volUnit = String(object.volUnit);
                if (object.priceUnit != null)
                    message.priceUnit = String(object.priceUnit);
                if (object.riskInfo != null) {
                    if (typeof object.riskInfo !== "object")
                        throw TypeError(".bydfi.contract.GridContract.riskInfo: object expected");
                    message.riskInfo = $root.bydfi.contract.GridContractRiskInfo.fromObject(object.riskInfo);
                }
                if (object.isDelete != null)
                    message.isDelete = object.isDelete | 0;
                if (object.liquidationFeeRate != null)
                    message.liquidationFeeRate = String(object.liquidationFeeRate);
                if (object.feeRateMode != null)
                    message.feeRateMode = object.feeRateMode | 0;
                if (object.leverageFeeRates) {
                    if (!Array.isArray(object.leverageFeeRates))
                        throw TypeError(".bydfi.contract.GridContract.leverageFeeRates: array expected");
                    message.leverageFeeRates = [];
                    for (var i = 0; i < object.leverageFeeRates.length; ++i) {
                        if (typeof object.leverageFeeRates[i] !== "object")
                            throw TypeError(".bydfi.contract.GridContract.leverageFeeRates: object expected");
                        message.leverageFeeRates[i] = $root.bydfi.contract.ContractFeeRate.fromObject(object.leverageFeeRates[i]);
                    }
                }
                if (object.contractId != null)
                    message.contractId = object.contractId | 0;
                return message;
            };

            GridContract.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults)
                    object.leverageFeeRates = [];
                if (options.defaults) {
                    object.symbol = "";
                    object.maxLeverage = 0;
                    object.gridQuantityLimit = 0;
                    object.priceBottomPercentage = "";
                    object.priceTopPercentage = "";
                    object.minProfitSpread = "";
                    object.amountScale = 0;
                    object.baseCoin = "";
                    object.baseCoinName = "";
                    object.baseCoinIconUrl = "";
                    object.quoteCoin = "";
                    object.quoteCoinName = "";
                    object.settleCoin = "";
                    object.state = 0;
                    object.isReverse = false;
                    object.contractSize = "";
                    object.takerFeeRate = "";
                    object.maintenanceMarginRate = "";
                    object.priceScale = 0;
                    object.minVol = "";
                    object.volUnit = "";
                    object.priceUnit = "";
                    object.riskInfo = null;
                    object.isDelete = 0;
                    object.liquidationFeeRate = "";
                    object.feeRateMode = 0;
                    object.contractId = 0;
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.maxLeverage != null && message.hasOwnProperty("maxLeverage"))
                    object.maxLeverage = message.maxLeverage;
                if (message.gridQuantityLimit != null && message.hasOwnProperty("gridQuantityLimit"))
                    object.gridQuantityLimit = message.gridQuantityLimit;
                if (message.priceBottomPercentage != null && message.hasOwnProperty("priceBottomPercentage"))
                    object.priceBottomPercentage = message.priceBottomPercentage;
                if (message.priceTopPercentage != null && message.hasOwnProperty("priceTopPercentage"))
                    object.priceTopPercentage = message.priceTopPercentage;
                if (message.minProfitSpread != null && message.hasOwnProperty("minProfitSpread"))
                    object.minProfitSpread = message.minProfitSpread;
                if (message.amountScale != null && message.hasOwnProperty("amountScale"))
                    object.amountScale = message.amountScale;
                if (message.baseCoin != null && message.hasOwnProperty("baseCoin"))
                    object.baseCoin = message.baseCoin;
                if (message.baseCoinName != null && message.hasOwnProperty("baseCoinName"))
                    object.baseCoinName = message.baseCoinName;
                if (message.baseCoinIconUrl != null && message.hasOwnProperty("baseCoinIconUrl"))
                    object.baseCoinIconUrl = message.baseCoinIconUrl;
                if (message.quoteCoin != null && message.hasOwnProperty("quoteCoin"))
                    object.quoteCoin = message.quoteCoin;
                if (message.quoteCoinName != null && message.hasOwnProperty("quoteCoinName"))
                    object.quoteCoinName = message.quoteCoinName;
                if (message.settleCoin != null && message.hasOwnProperty("settleCoin"))
                    object.settleCoin = message.settleCoin;
                if (message.state != null && message.hasOwnProperty("state"))
                    object.state = message.state;
                if (message.isReverse != null && message.hasOwnProperty("isReverse"))
                    object.isReverse = message.isReverse;
                if (message.contractSize != null && message.hasOwnProperty("contractSize"))
                    object.contractSize = message.contractSize;
                if (message.takerFeeRate != null && message.hasOwnProperty("takerFeeRate"))
                    object.takerFeeRate = message.takerFeeRate;
                if (message.maintenanceMarginRate != null && message.hasOwnProperty("maintenanceMarginRate"))
                    object.maintenanceMarginRate = message.maintenanceMarginRate;
                if (message.priceScale != null && message.hasOwnProperty("priceScale"))
                    object.priceScale = message.priceScale;
                if (message.minVol != null && message.hasOwnProperty("minVol"))
                    object.minVol = message.minVol;
                if (message.volUnit != null && message.hasOwnProperty("volUnit"))
                    object.volUnit = message.volUnit;
                if (message.priceUnit != null && message.hasOwnProperty("priceUnit"))
                    object.priceUnit = message.priceUnit;
                if (message.riskInfo != null && message.hasOwnProperty("riskInfo"))
                    object.riskInfo = $root.bydfi.contract.GridContractRiskInfo.toObject(message.riskInfo, options);
                if (message.isDelete != null && message.hasOwnProperty("isDelete"))
                    object.isDelete = message.isDelete;
                if (message.liquidationFeeRate != null && message.hasOwnProperty("liquidationFeeRate"))
                    object.liquidationFeeRate = message.liquidationFeeRate;
                if (message.feeRateMode != null && message.hasOwnProperty("feeRateMode"))
                    object.feeRateMode = message.feeRateMode;
                if (message.leverageFeeRates && message.leverageFeeRates.length) {
                    object.leverageFeeRates = [];
                    for (var j = 0; j < message.leverageFeeRates.length; ++j)
                        object.leverageFeeRates[j] = $root.bydfi.contract.ContractFeeRate.toObject(message.leverageFeeRates[j], options);
                }
                if (message.contractId != null && message.hasOwnProperty("contractId"))
                    object.contractId = message.contractId;
                return object;
            };

            GridContract.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return GridContract;
        })();

        contract.GridContractRobot = (function() {

            function GridContractRobot(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            GridContractRobot.prototype.robotId = 0;
            GridContractRobot.prototype.symbol = "";
            GridContractRobot.prototype.side = 0;
            GridContractRobot.prototype.priceRangeMin = "";
            GridContractRobot.prototype.priceRangeMax = "";
            GridContractRobot.prototype.gridQuantity = 0;
            GridContractRobot.prototype.leverage = 0;
            GridContractRobot.prototype.initialInvestment = "";
            GridContractRobot.prototype.stopTopPrice = null;
            GridContractRobot.prototype.stopBottomPrice = null;
            GridContractRobot.prototype.state = 0;
            GridContractRobot.prototype.startTime = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            GridContractRobot.prototype.createTime = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            GridContractRobot.prototype.stopTime = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            GridContractRobot.prototype.matchedTrades = null;
            GridContractRobot.prototype.totalInvestment = "";
            GridContractRobot.prototype.totalProfit = null;
            GridContractRobot.prototype.gridMode = 0;
            GridContractRobot.prototype.stopCase = 0;
            GridContractRobot.prototype.startPrice = null;
            GridContractRobot.prototype.matchedProfit = "";
            GridContractRobot.prototype.unmatchedPnL = "";
            GridContractRobot.prototype.totalWithdraw = null;
            GridContractRobot.prototype.totalFee = null;
            GridContractRobot.prototype.totalFundingFee = null;
            GridContractRobot.prototype.equity = "";
            GridContractRobot.prototype.availableBalance = "";
            GridContractRobot.prototype.cashBalance = "";
            GridContractRobot.prototype.takeProfitAmount = null;
            GridContractRobot.prototype.stopLossAmount = null;
            GridContractRobot.prototype.robotTpStopType = "";
            GridContractRobot.prototype.robotSlStopType = "";
            GridContractRobot.prototype.insufficientBalance = null;
            GridContractRobot.prototype.isAiCreate = null;
            GridContractRobot.prototype.activityId = null;
            GridContractRobot.prototype.combineStopParam = null;
            GridContractRobot.prototype.pauseType = null;
            GridContractRobot.prototype.resumeTime = null;

            var $oneOfFields;

            Object.defineProperty(GridContractRobot.prototype, "_stopTopPrice", {
                get: $util.oneOfGetter($oneOfFields = ["stopTopPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_stopBottomPrice", {
                get: $util.oneOfGetter($oneOfFields = ["stopBottomPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_matchedTrades", {
                get: $util.oneOfGetter($oneOfFields = ["matchedTrades"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_totalProfit", {
                get: $util.oneOfGetter($oneOfFields = ["totalProfit"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_startPrice", {
                get: $util.oneOfGetter($oneOfFields = ["startPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_totalWithdraw", {
                get: $util.oneOfGetter($oneOfFields = ["totalWithdraw"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_totalFee", {
                get: $util.oneOfGetter($oneOfFields = ["totalFee"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_totalFundingFee", {
                get: $util.oneOfGetter($oneOfFields = ["totalFundingFee"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_takeProfitAmount", {
                get: $util.oneOfGetter($oneOfFields = ["takeProfitAmount"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_stopLossAmount", {
                get: $util.oneOfGetter($oneOfFields = ["stopLossAmount"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_insufficientBalance", {
                get: $util.oneOfGetter($oneOfFields = ["insufficientBalance"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_isAiCreate", {
                get: $util.oneOfGetter($oneOfFields = ["isAiCreate"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_activityId", {
                get: $util.oneOfGetter($oneOfFields = ["activityId"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_combineStopParam", {
                get: $util.oneOfGetter($oneOfFields = ["combineStopParam"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_pauseType", {
                get: $util.oneOfGetter($oneOfFields = ["pauseType"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(GridContractRobot.prototype, "_resumeTime", {
                get: $util.oneOfGetter($oneOfFields = ["resumeTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            GridContractRobot.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.GridContractRobot();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.robotId = reader.int32();
                            break;
                        }
                    case 2: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 3: {
                            message.side = reader.int32();
                            break;
                        }
                    case 4: {
                            message.priceRangeMin = reader.string();
                            break;
                        }
                    case 5: {
                            message.priceRangeMax = reader.string();
                            break;
                        }
                    case 6: {
                            message.gridQuantity = reader.int32();
                            break;
                        }
                    case 7: {
                            message.leverage = reader.int32();
                            break;
                        }
                    case 8: {
                            message.initialInvestment = reader.string();
                            break;
                        }
                    case 9: {
                            message.stopTopPrice = reader.string();
                            break;
                        }
                    case 10: {
                            message.stopBottomPrice = reader.string();
                            break;
                        }
                    case 11: {
                            message.state = reader.int32();
                            break;
                        }
                    case 12: {
                            message.startTime = reader.int64();
                            break;
                        }
                    case 13: {
                            message.createTime = reader.int64();
                            break;
                        }
                    case 14: {
                            message.stopTime = reader.int64();
                            break;
                        }
                    case 15: {
                            message.matchedTrades = reader.int32();
                            break;
                        }
                    case 16: {
                            message.totalInvestment = reader.string();
                            break;
                        }
                    case 17: {
                            message.totalProfit = reader.string();
                            break;
                        }
                    case 18: {
                            message.gridMode = reader.int32();
                            break;
                        }
                    case 19: {
                            message.stopCase = reader.int32();
                            break;
                        }
                    case 20: {
                            message.startPrice = reader.string();
                            break;
                        }
                    case 21: {
                            message.matchedProfit = reader.string();
                            break;
                        }
                    case 22: {
                            message.unmatchedPnL = reader.string();
                            break;
                        }
                    case 23: {
                            message.totalWithdraw = reader.string();
                            break;
                        }
                    case 24: {
                            message.totalFee = reader.string();
                            break;
                        }
                    case 25: {
                            message.totalFundingFee = reader.string();
                            break;
                        }
                    case 26: {
                            message.equity = reader.string();
                            break;
                        }
                    case 27: {
                            message.availableBalance = reader.string();
                            break;
                        }
                    case 28: {
                            message.cashBalance = reader.string();
                            break;
                        }
                    case 29: {
                            message.takeProfitAmount = reader.string();
                            break;
                        }
                    case 30: {
                            message.stopLossAmount = reader.string();
                            break;
                        }
                    case 31: {
                            message.robotTpStopType = reader.string();
                            break;
                        }
                    case 32: {
                            message.robotSlStopType = reader.string();
                            break;
                        }
                    case 33: {
                            message.insufficientBalance = reader.bool();
                            break;
                        }
                    case 34: {
                            message.isAiCreate = reader.int32();
                            break;
                        }
                    case 35: {
                            message.activityId = reader.int64();
                            break;
                        }
                    case 36: {
                            message.combineStopParam = reader.int32();
                            break;
                        }
                    case 37: {
                            message.pauseType = reader.int32();
                            break;
                        }
                    case 38: {
                            message.resumeTime = reader.int64();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            GridContractRobot.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.GridContractRobot)
                    return object;
                var message = new $root.bydfi.contract.GridContractRobot();
                if (object.robotId != null)
                    message.robotId = object.robotId | 0;
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.side != null)
                    message.side = object.side | 0;
                if (object.priceRangeMin != null)
                    message.priceRangeMin = String(object.priceRangeMin);
                if (object.priceRangeMax != null)
                    message.priceRangeMax = String(object.priceRangeMax);
                if (object.gridQuantity != null)
                    message.gridQuantity = object.gridQuantity | 0;
                if (object.leverage != null)
                    message.leverage = object.leverage | 0;
                if (object.initialInvestment != null)
                    message.initialInvestment = String(object.initialInvestment);
                if (object.stopTopPrice != null)
                    message.stopTopPrice = String(object.stopTopPrice);
                if (object.stopBottomPrice != null)
                    message.stopBottomPrice = String(object.stopBottomPrice);
                if (object.state != null)
                    message.state = object.state | 0;
                if (object.startTime != null)
                    if ($util.Long)
                        (message.startTime = $util.Long.fromValue(object.startTime)).unsigned = false;
                    else if (typeof object.startTime === "string")
                        message.startTime = parseInt(object.startTime, 10);
                    else if (typeof object.startTime === "number")
                        message.startTime = object.startTime;
                    else if (typeof object.startTime === "object")
                        message.startTime = new $util.LongBits(object.startTime.low >>> 0, object.startTime.high >>> 0).toNumber();
                if (object.createTime != null)
                    if ($util.Long)
                        (message.createTime = $util.Long.fromValue(object.createTime)).unsigned = false;
                    else if (typeof object.createTime === "string")
                        message.createTime = parseInt(object.createTime, 10);
                    else if (typeof object.createTime === "number")
                        message.createTime = object.createTime;
                    else if (typeof object.createTime === "object")
                        message.createTime = new $util.LongBits(object.createTime.low >>> 0, object.createTime.high >>> 0).toNumber();
                if (object.stopTime != null)
                    if ($util.Long)
                        (message.stopTime = $util.Long.fromValue(object.stopTime)).unsigned = false;
                    else if (typeof object.stopTime === "string")
                        message.stopTime = parseInt(object.stopTime, 10);
                    else if (typeof object.stopTime === "number")
                        message.stopTime = object.stopTime;
                    else if (typeof object.stopTime === "object")
                        message.stopTime = new $util.LongBits(object.stopTime.low >>> 0, object.stopTime.high >>> 0).toNumber();
                if (object.matchedTrades != null)
                    message.matchedTrades = object.matchedTrades | 0;
                if (object.totalInvestment != null)
                    message.totalInvestment = String(object.totalInvestment);
                if (object.totalProfit != null)
                    message.totalProfit = String(object.totalProfit);
                if (object.gridMode != null)
                    message.gridMode = object.gridMode | 0;
                if (object.stopCase != null)
                    message.stopCase = object.stopCase | 0;
                if (object.startPrice != null)
                    message.startPrice = String(object.startPrice);
                if (object.matchedProfit != null)
                    message.matchedProfit = String(object.matchedProfit);
                if (object.unmatchedPnL != null)
                    message.unmatchedPnL = String(object.unmatchedPnL);
                if (object.totalWithdraw != null)
                    message.totalWithdraw = String(object.totalWithdraw);
                if (object.totalFee != null)
                    message.totalFee = String(object.totalFee);
                if (object.totalFundingFee != null)
                    message.totalFundingFee = String(object.totalFundingFee);
                if (object.equity != null)
                    message.equity = String(object.equity);
                if (object.availableBalance != null)
                    message.availableBalance = String(object.availableBalance);
                if (object.cashBalance != null)
                    message.cashBalance = String(object.cashBalance);
                if (object.takeProfitAmount != null)
                    message.takeProfitAmount = String(object.takeProfitAmount);
                if (object.stopLossAmount != null)
                    message.stopLossAmount = String(object.stopLossAmount);
                if (object.robotTpStopType != null)
                    message.robotTpStopType = String(object.robotTpStopType);
                if (object.robotSlStopType != null)
                    message.robotSlStopType = String(object.robotSlStopType);
                if (object.insufficientBalance != null)
                    message.insufficientBalance = Boolean(object.insufficientBalance);
                if (object.isAiCreate != null)
                    message.isAiCreate = object.isAiCreate | 0;
                if (object.activityId != null)
                    if ($util.Long)
                        (message.activityId = $util.Long.fromValue(object.activityId)).unsigned = false;
                    else if (typeof object.activityId === "string")
                        message.activityId = parseInt(object.activityId, 10);
                    else if (typeof object.activityId === "number")
                        message.activityId = object.activityId;
                    else if (typeof object.activityId === "object")
                        message.activityId = new $util.LongBits(object.activityId.low >>> 0, object.activityId.high >>> 0).toNumber();
                if (object.combineStopParam != null)
                    message.combineStopParam = object.combineStopParam | 0;
                if (object.pauseType != null)
                    message.pauseType = object.pauseType | 0;
                if (object.resumeTime != null)
                    if ($util.Long)
                        (message.resumeTime = $util.Long.fromValue(object.resumeTime)).unsigned = false;
                    else if (typeof object.resumeTime === "string")
                        message.resumeTime = parseInt(object.resumeTime, 10);
                    else if (typeof object.resumeTime === "number")
                        message.resumeTime = object.resumeTime;
                    else if (typeof object.resumeTime === "object")
                        message.resumeTime = new $util.LongBits(object.resumeTime.low >>> 0, object.resumeTime.high >>> 0).toNumber();
                return message;
            };

            GridContractRobot.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.robotId = 0;
                    object.symbol = "";
                    object.side = 0;
                    object.priceRangeMin = "";
                    object.priceRangeMax = "";
                    object.gridQuantity = 0;
                    object.leverage = 0;
                    object.initialInvestment = "";
                    object.state = 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.startTime = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.startTime = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.createTime = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.createTime = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.stopTime = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.stopTime = options.longs === String ? "0" : 0;
                    object.totalInvestment = "";
                    object.gridMode = 0;
                    object.stopCase = 0;
                    object.matchedProfit = "";
                    object.unmatchedPnL = "";
                    object.equity = "";
                    object.availableBalance = "";
                    object.cashBalance = "";
                    object.robotTpStopType = "";
                    object.robotSlStopType = "";
                }
                if (message.robotId != null && message.hasOwnProperty("robotId"))
                    object.robotId = message.robotId;
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.side != null && message.hasOwnProperty("side"))
                    object.side = message.side;
                if (message.priceRangeMin != null && message.hasOwnProperty("priceRangeMin"))
                    object.priceRangeMin = message.priceRangeMin;
                if (message.priceRangeMax != null && message.hasOwnProperty("priceRangeMax"))
                    object.priceRangeMax = message.priceRangeMax;
                if (message.gridQuantity != null && message.hasOwnProperty("gridQuantity"))
                    object.gridQuantity = message.gridQuantity;
                if (message.leverage != null && message.hasOwnProperty("leverage"))
                    object.leverage = message.leverage;
                if (message.initialInvestment != null && message.hasOwnProperty("initialInvestment"))
                    object.initialInvestment = message.initialInvestment;
                if (message.stopTopPrice != null && message.hasOwnProperty("stopTopPrice")) {
                    object.stopTopPrice = message.stopTopPrice;
                    if (options.oneofs)
                        object._stopTopPrice = "stopTopPrice";
                }
                if (message.stopBottomPrice != null && message.hasOwnProperty("stopBottomPrice")) {
                    object.stopBottomPrice = message.stopBottomPrice;
                    if (options.oneofs)
                        object._stopBottomPrice = "stopBottomPrice";
                }
                if (message.state != null && message.hasOwnProperty("state"))
                    object.state = message.state;
                if (message.startTime != null && message.hasOwnProperty("startTime"))
                    if (typeof message.startTime === "number")
                        object.startTime = options.longs === String ? String(message.startTime) : message.startTime;
                    else
                        object.startTime = options.longs === String ? $util.Long.prototype.toString.call(message.startTime) : options.longs === Number ? new $util.LongBits(message.startTime.low >>> 0, message.startTime.high >>> 0).toNumber() : message.startTime;
                if (message.createTime != null && message.hasOwnProperty("createTime"))
                    if (typeof message.createTime === "number")
                        object.createTime = options.longs === String ? String(message.createTime) : message.createTime;
                    else
                        object.createTime = options.longs === String ? $util.Long.prototype.toString.call(message.createTime) : options.longs === Number ? new $util.LongBits(message.createTime.low >>> 0, message.createTime.high >>> 0).toNumber() : message.createTime;
                if (message.stopTime != null && message.hasOwnProperty("stopTime"))
                    if (typeof message.stopTime === "number")
                        object.stopTime = options.longs === String ? String(message.stopTime) : message.stopTime;
                    else
                        object.stopTime = options.longs === String ? $util.Long.prototype.toString.call(message.stopTime) : options.longs === Number ? new $util.LongBits(message.stopTime.low >>> 0, message.stopTime.high >>> 0).toNumber() : message.stopTime;
                if (message.matchedTrades != null && message.hasOwnProperty("matchedTrades")) {
                    object.matchedTrades = message.matchedTrades;
                    if (options.oneofs)
                        object._matchedTrades = "matchedTrades";
                }
                if (message.totalInvestment != null && message.hasOwnProperty("totalInvestment"))
                    object.totalInvestment = message.totalInvestment;
                if (message.totalProfit != null && message.hasOwnProperty("totalProfit")) {
                    object.totalProfit = message.totalProfit;
                    if (options.oneofs)
                        object._totalProfit = "totalProfit";
                }
                if (message.gridMode != null && message.hasOwnProperty("gridMode"))
                    object.gridMode = message.gridMode;
                if (message.stopCase != null && message.hasOwnProperty("stopCase"))
                    object.stopCase = message.stopCase;
                if (message.startPrice != null && message.hasOwnProperty("startPrice")) {
                    object.startPrice = message.startPrice;
                    if (options.oneofs)
                        object._startPrice = "startPrice";
                }
                if (message.matchedProfit != null && message.hasOwnProperty("matchedProfit"))
                    object.matchedProfit = message.matchedProfit;
                if (message.unmatchedPnL != null && message.hasOwnProperty("unmatchedPnL"))
                    object.unmatchedPnL = message.unmatchedPnL;
                if (message.totalWithdraw != null && message.hasOwnProperty("totalWithdraw")) {
                    object.totalWithdraw = message.totalWithdraw;
                    if (options.oneofs)
                        object._totalWithdraw = "totalWithdraw";
                }
                if (message.totalFee != null && message.hasOwnProperty("totalFee")) {
                    object.totalFee = message.totalFee;
                    if (options.oneofs)
                        object._totalFee = "totalFee";
                }
                if (message.totalFundingFee != null && message.hasOwnProperty("totalFundingFee")) {
                    object.totalFundingFee = message.totalFundingFee;
                    if (options.oneofs)
                        object._totalFundingFee = "totalFundingFee";
                }
                if (message.equity != null && message.hasOwnProperty("equity"))
                    object.equity = message.equity;
                if (message.availableBalance != null && message.hasOwnProperty("availableBalance"))
                    object.availableBalance = message.availableBalance;
                if (message.cashBalance != null && message.hasOwnProperty("cashBalance"))
                    object.cashBalance = message.cashBalance;
                if (message.takeProfitAmount != null && message.hasOwnProperty("takeProfitAmount")) {
                    object.takeProfitAmount = message.takeProfitAmount;
                    if (options.oneofs)
                        object._takeProfitAmount = "takeProfitAmount";
                }
                if (message.stopLossAmount != null && message.hasOwnProperty("stopLossAmount")) {
                    object.stopLossAmount = message.stopLossAmount;
                    if (options.oneofs)
                        object._stopLossAmount = "stopLossAmount";
                }
                if (message.robotTpStopType != null && message.hasOwnProperty("robotTpStopType"))
                    object.robotTpStopType = message.robotTpStopType;
                if (message.robotSlStopType != null && message.hasOwnProperty("robotSlStopType"))
                    object.robotSlStopType = message.robotSlStopType;
                if (message.insufficientBalance != null && message.hasOwnProperty("insufficientBalance")) {
                    object.insufficientBalance = message.insufficientBalance;
                    if (options.oneofs)
                        object._insufficientBalance = "insufficientBalance";
                }
                if (message.isAiCreate != null && message.hasOwnProperty("isAiCreate")) {
                    object.isAiCreate = message.isAiCreate;
                    if (options.oneofs)
                        object._isAiCreate = "isAiCreate";
                }
                if (message.activityId != null && message.hasOwnProperty("activityId")) {
                    if (typeof message.activityId === "number")
                        object.activityId = options.longs === String ? String(message.activityId) : message.activityId;
                    else
                        object.activityId = options.longs === String ? $util.Long.prototype.toString.call(message.activityId) : options.longs === Number ? new $util.LongBits(message.activityId.low >>> 0, message.activityId.high >>> 0).toNumber() : message.activityId;
                    if (options.oneofs)
                        object._activityId = "activityId";
                }
                if (message.combineStopParam != null && message.hasOwnProperty("combineStopParam")) {
                    object.combineStopParam = message.combineStopParam;
                    if (options.oneofs)
                        object._combineStopParam = "combineStopParam";
                }
                if (message.pauseType != null && message.hasOwnProperty("pauseType")) {
                    object.pauseType = message.pauseType;
                    if (options.oneofs)
                        object._pauseType = "pauseType";
                }
                if (message.resumeTime != null && message.hasOwnProperty("resumeTime")) {
                    if (typeof message.resumeTime === "number")
                        object.resumeTime = options.longs === String ? String(message.resumeTime) : message.resumeTime;
                    else
                        object.resumeTime = options.longs === String ? $util.Long.prototype.toString.call(message.resumeTime) : options.longs === Number ? new $util.LongBits(message.resumeTime.low >>> 0, message.resumeTime.high >>> 0).toNumber() : message.resumeTime;
                    if (options.oneofs)
                        object._resumeTime = "resumeTime";
                }
                return object;
            };

            GridContractRobot.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return GridContractRobot;
        })();

        contract.GridContractInvestMultiplier = (function() {

            function GridContractInvestMultiplier(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            GridContractInvestMultiplier.prototype.investMultiplier = "";

            GridContractInvestMultiplier.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.GridContractInvestMultiplier();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.investMultiplier = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            GridContractInvestMultiplier.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.GridContractInvestMultiplier)
                    return object;
                var message = new $root.bydfi.contract.GridContractInvestMultiplier();
                if (object.investMultiplier != null)
                    message.investMultiplier = String(object.investMultiplier);
                return message;
            };

            GridContractInvestMultiplier.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults)
                    object.investMultiplier = "";
                if (message.investMultiplier != null && message.hasOwnProperty("investMultiplier"))
                    object.investMultiplier = message.investMultiplier;
                return object;
            };

            GridContractInvestMultiplier.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return GridContractInvestMultiplier;
        })();

        contract.IndexPrice = (function() {

            function IndexPrice(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            IndexPrice.prototype.symbol = "";
            IndexPrice.prototype.price = "";

            IndexPrice.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.IndexPrice();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.price = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            IndexPrice.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.IndexPrice)
                    return object;
                var message = new $root.bydfi.contract.IndexPrice();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.price != null)
                    message.price = String(object.price);
                return message;
            };

            IndexPrice.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.price = "";
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.price != null && message.hasOwnProperty("price"))
                    object.price = message.price;
                return object;
            };

            IndexPrice.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return IndexPrice;
        })();

        contract.LeverageMode = (function() {

            function LeverageMode(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            LeverageMode.prototype.lm = null;

            var $oneOfFields;

            Object.defineProperty(LeverageMode.prototype, "_lm", {
                get: $util.oneOfGetter($oneOfFields = ["lm"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            LeverageMode.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.LeverageMode();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.lm = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            LeverageMode.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.LeverageMode)
                    return object;
                var message = new $root.bydfi.contract.LeverageMode();
                if (object.lm != null)
                    message.lm = object.lm | 0;
                return message;
            };

            LeverageMode.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (message.lm != null && message.hasOwnProperty("lm")) {
                    object.lm = message.lm;
                    if (options.oneofs)
                        object._lm = "lm";
                }
                return object;
            };

            LeverageMode.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return LeverageMode;
        })();

        contract.Liquidate = (function() {

            function Liquidate(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            Liquidate.prototype.notifyType = 0;
            Liquidate.prototype.openType = 0;
            Liquidate.prototype.dn = null;
            Liquidate.prototype.dne = null;
            Liquidate.prototype.multiAssets = false;
            Liquidate.prototype.marginRate = null;

            var $oneOfFields;

            Object.defineProperty(Liquidate.prototype, "_dn", {
                get: $util.oneOfGetter($oneOfFields = ["dn"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Liquidate.prototype, "_dne", {
                get: $util.oneOfGetter($oneOfFields = ["dne"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(Liquidate.prototype, "_marginRate", {
                get: $util.oneOfGetter($oneOfFields = ["marginRate"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Liquidate.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.Liquidate();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.notifyType = reader.int32();
                            break;
                        }
                    case 2: {
                            message.openType = reader.int32();
                            break;
                        }
                    case 3: {
                            message.dn = reader.string();
                            break;
                        }
                    case 4: {
                            message.dne = reader.string();
                            break;
                        }
                    case 5: {
                            message.multiAssets = reader.bool();
                            break;
                        }
                    case 6: {
                            message.marginRate = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            Liquidate.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.Liquidate)
                    return object;
                var message = new $root.bydfi.contract.Liquidate();
                if (object.notifyType != null)
                    message.notifyType = object.notifyType | 0;
                if (object.openType != null)
                    message.openType = object.openType | 0;
                if (object.dn != null)
                    message.dn = String(object.dn);
                if (object.dne != null)
                    message.dne = String(object.dne);
                if (object.multiAssets != null)
                    message.multiAssets = Boolean(object.multiAssets);
                if (object.marginRate != null)
                    message.marginRate = String(object.marginRate);
                return message;
            };

            Liquidate.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.notifyType = 0;
                    object.openType = 0;
                    object.multiAssets = false;
                }
                if (message.notifyType != null && message.hasOwnProperty("notifyType"))
                    object.notifyType = message.notifyType;
                if (message.openType != null && message.hasOwnProperty("openType"))
                    object.openType = message.openType;
                if (message.dn != null && message.hasOwnProperty("dn")) {
                    object.dn = message.dn;
                    if (options.oneofs)
                        object._dn = "dn";
                }
                if (message.dne != null && message.hasOwnProperty("dne")) {
                    object.dne = message.dne;
                    if (options.oneofs)
                        object._dne = "dne";
                }
                if (message.multiAssets != null && message.hasOwnProperty("multiAssets"))
                    object.multiAssets = message.multiAssets;
                if (message.marginRate != null && message.hasOwnProperty("marginRate")) {
                    object.marginRate = message.marginRate;
                    if (options.oneofs)
                        object._marginRate = "marginRate";
                }
                return object;
            };

            Liquidate.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return Liquidate;
        })();

        contract.LiquidateRiskChange = (function() {

            function LiquidateRiskChange(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            LiquidateRiskChange.prototype.symbol = "";
            LiquidateRiskChange.prototype.positionId = null;
            LiquidateRiskChange.prototype.liquidatePrice = null;
            LiquidateRiskChange.prototype.marginRatio = null;
            LiquidateRiskChange.prototype.adlLevel = 0;

            var $oneOfFields;

            Object.defineProperty(LiquidateRiskChange.prototype, "_positionId", {
                get: $util.oneOfGetter($oneOfFields = ["positionId"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(LiquidateRiskChange.prototype, "_liquidatePrice", {
                get: $util.oneOfGetter($oneOfFields = ["liquidatePrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(LiquidateRiskChange.prototype, "_marginRatio", {
                get: $util.oneOfGetter($oneOfFields = ["marginRatio"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            LiquidateRiskChange.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.LiquidateRiskChange();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.positionId = reader.int64();
                            break;
                        }
                    case 3: {
                            message.liquidatePrice = reader.string();
                            break;
                        }
                    case 4: {
                            message.marginRatio = reader.string();
                            break;
                        }
                    case 5: {
                            message.adlLevel = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            LiquidateRiskChange.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.LiquidateRiskChange)
                    return object;
                var message = new $root.bydfi.contract.LiquidateRiskChange();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.positionId != null)
                    if ($util.Long)
                        (message.positionId = $util.Long.fromValue(object.positionId)).unsigned = false;
                    else if (typeof object.positionId === "string")
                        message.positionId = parseInt(object.positionId, 10);
                    else if (typeof object.positionId === "number")
                        message.positionId = object.positionId;
                    else if (typeof object.positionId === "object")
                        message.positionId = new $util.LongBits(object.positionId.low >>> 0, object.positionId.high >>> 0).toNumber();
                if (object.liquidatePrice != null)
                    message.liquidatePrice = String(object.liquidatePrice);
                if (object.marginRatio != null)
                    message.marginRatio = String(object.marginRatio);
                if (object.adlLevel != null)
                    message.adlLevel = object.adlLevel | 0;
                return message;
            };

            LiquidateRiskChange.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.adlLevel = 0;
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.positionId != null && message.hasOwnProperty("positionId")) {
                    if (typeof message.positionId === "number")
                        object.positionId = options.longs === String ? String(message.positionId) : message.positionId;
                    else
                        object.positionId = options.longs === String ? $util.Long.prototype.toString.call(message.positionId) : options.longs === Number ? new $util.LongBits(message.positionId.low >>> 0, message.positionId.high >>> 0).toNumber() : message.positionId;
                    if (options.oneofs)
                        object._positionId = "positionId";
                }
                if (message.liquidatePrice != null && message.hasOwnProperty("liquidatePrice")) {
                    object.liquidatePrice = message.liquidatePrice;
                    if (options.oneofs)
                        object._liquidatePrice = "liquidatePrice";
                }
                if (message.marginRatio != null && message.hasOwnProperty("marginRatio")) {
                    object.marginRatio = message.marginRatio;
                    if (options.oneofs)
                        object._marginRatio = "marginRatio";
                }
                if (message.adlLevel != null && message.hasOwnProperty("adlLevel"))
                    object.adlLevel = message.adlLevel;
                return object;
            };

            LiquidateRiskChange.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return LiquidateRiskChange;
        })();

        contract.MarketOrderDeal = (function() {

            function MarketOrderDeal(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            MarketOrderDeal.prototype.id = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            MarketOrderDeal.prototype.s = "";
            MarketOrderDeal.prototype.uid = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            MarketOrderDeal.prototype.oid = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            MarketOrderDeal.prototype.pid = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            MarketOrderDeal.prototype.ouid = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            MarketOrderDeal.prototype.ooid = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            MarketOrderDeal.prototype.os = 0;
            MarketOrderDeal.prototype.p = "";
            MarketOrderDeal.prototype.v = "";
            MarketOrderDeal.prototype.fc = "";
            MarketOrderDeal.prototype.f = "";
            MarketOrderDeal.prototype.pf = "";
            MarketOrderDeal.prototype.it = false;
            MarketOrderDeal.prototype.m = false;
            MarketOrderDeal.prototype.t = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            MarketOrderDeal.prototype.pm = 0;

            MarketOrderDeal.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.MarketOrderDeal();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.id = reader.int64();
                            break;
                        }
                    case 2: {
                            message.s = reader.string();
                            break;
                        }
                    case 3: {
                            message.uid = reader.int64();
                            break;
                        }
                    case 4: {
                            message.oid = reader.int64();
                            break;
                        }
                    case 5: {
                            message.pid = reader.int64();
                            break;
                        }
                    case 6: {
                            message.ouid = reader.int64();
                            break;
                        }
                    case 7: {
                            message.ooid = reader.int64();
                            break;
                        }
                    case 8: {
                            message.os = reader.int32();
                            break;
                        }
                    case 9: {
                            message.p = reader.string();
                            break;
                        }
                    case 10: {
                            message.v = reader.string();
                            break;
                        }
                    case 11: {
                            message.fc = reader.string();
                            break;
                        }
                    case 12: {
                            message.f = reader.string();
                            break;
                        }
                    case 13: {
                            message.pf = reader.string();
                            break;
                        }
                    case 14: {
                            message.it = reader.bool();
                            break;
                        }
                    case 15: {
                            message.m = reader.bool();
                            break;
                        }
                    case 16: {
                            message.t = reader.int64();
                            break;
                        }
                    case 17: {
                            message.pm = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            MarketOrderDeal.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.MarketOrderDeal)
                    return object;
                var message = new $root.bydfi.contract.MarketOrderDeal();
                if (object.id != null)
                    if ($util.Long)
                        (message.id = $util.Long.fromValue(object.id)).unsigned = false;
                    else if (typeof object.id === "string")
                        message.id = parseInt(object.id, 10);
                    else if (typeof object.id === "number")
                        message.id = object.id;
                    else if (typeof object.id === "object")
                        message.id = new $util.LongBits(object.id.low >>> 0, object.id.high >>> 0).toNumber();
                if (object.s != null)
                    message.s = String(object.s);
                if (object.uid != null)
                    if ($util.Long)
                        (message.uid = $util.Long.fromValue(object.uid)).unsigned = false;
                    else if (typeof object.uid === "string")
                        message.uid = parseInt(object.uid, 10);
                    else if (typeof object.uid === "number")
                        message.uid = object.uid;
                    else if (typeof object.uid === "object")
                        message.uid = new $util.LongBits(object.uid.low >>> 0, object.uid.high >>> 0).toNumber();
                if (object.oid != null)
                    if ($util.Long)
                        (message.oid = $util.Long.fromValue(object.oid)).unsigned = false;
                    else if (typeof object.oid === "string")
                        message.oid = parseInt(object.oid, 10);
                    else if (typeof object.oid === "number")
                        message.oid = object.oid;
                    else if (typeof object.oid === "object")
                        message.oid = new $util.LongBits(object.oid.low >>> 0, object.oid.high >>> 0).toNumber();
                if (object.pid != null)
                    if ($util.Long)
                        (message.pid = $util.Long.fromValue(object.pid)).unsigned = false;
                    else if (typeof object.pid === "string")
                        message.pid = parseInt(object.pid, 10);
                    else if (typeof object.pid === "number")
                        message.pid = object.pid;
                    else if (typeof object.pid === "object")
                        message.pid = new $util.LongBits(object.pid.low >>> 0, object.pid.high >>> 0).toNumber();
                if (object.ouid != null)
                    if ($util.Long)
                        (message.ouid = $util.Long.fromValue(object.ouid)).unsigned = false;
                    else if (typeof object.ouid === "string")
                        message.ouid = parseInt(object.ouid, 10);
                    else if (typeof object.ouid === "number")
                        message.ouid = object.ouid;
                    else if (typeof object.ouid === "object")
                        message.ouid = new $util.LongBits(object.ouid.low >>> 0, object.ouid.high >>> 0).toNumber();
                if (object.ooid != null)
                    if ($util.Long)
                        (message.ooid = $util.Long.fromValue(object.ooid)).unsigned = false;
                    else if (typeof object.ooid === "string")
                        message.ooid = parseInt(object.ooid, 10);
                    else if (typeof object.ooid === "number")
                        message.ooid = object.ooid;
                    else if (typeof object.ooid === "object")
                        message.ooid = new $util.LongBits(object.ooid.low >>> 0, object.ooid.high >>> 0).toNumber();
                switch (object.os) {
                default:
                    if (typeof object.os === "number") {
                        message.os = object.os;
                        break;
                    }
                    break;
                case "ORDER_SIDE_UNKNOWN":
                case 0:
                    message.os = 0;
                    break;
                case "BID_OPEN_LONG":
                case 1:
                    message.os = 1;
                    break;
                case "BID_CLOSE_SHORT":
                case 2:
                    message.os = 2;
                    break;
                case "ASK_OPEN_SHORT":
                case 3:
                    message.os = 3;
                    break;
                case "ASK_CLOSE_LONG":
                case 4:
                    message.os = 4;
                    break;
                }
                if (object.p != null)
                    message.p = String(object.p);
                if (object.v != null)
                    message.v = String(object.v);
                if (object.fc != null)
                    message.fc = String(object.fc);
                if (object.f != null)
                    message.f = String(object.f);
                if (object.pf != null)
                    message.pf = String(object.pf);
                if (object.it != null)
                    message.it = Boolean(object.it);
                if (object.m != null)
                    message.m = Boolean(object.m);
                if (object.t != null)
                    if ($util.Long)
                        (message.t = $util.Long.fromValue(object.t)).unsigned = false;
                    else if (typeof object.t === "string")
                        message.t = parseInt(object.t, 10);
                    else if (typeof object.t === "number")
                        message.t = object.t;
                    else if (typeof object.t === "object")
                        message.t = new $util.LongBits(object.t.low >>> 0, object.t.high >>> 0).toNumber();
                switch (object.pm) {
                default:
                    if (typeof object.pm === "number") {
                        message.pm = object.pm;
                        break;
                    }
                    break;
                case "POSITION_MODE_UNKNOWN":
                case 0:
                    message.pm = 0;
                    break;
                case "HEDGE_MODE":
                case 1:
                    message.pm = 1;
                    break;
                case "ONE_WAY_MODE":
                case 2:
                    message.pm = 2;
                    break;
                }
                return message;
            };

            MarketOrderDeal.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.id = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.id = options.longs === String ? "0" : 0;
                    object.s = "";
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.uid = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.uid = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.oid = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.oid = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.pid = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.pid = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.ouid = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.ouid = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.ooid = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.ooid = options.longs === String ? "0" : 0;
                    object.os = options.enums === String ? "ORDER_SIDE_UNKNOWN" : 0;
                    object.p = "";
                    object.v = "";
                    object.fc = "";
                    object.f = "";
                    object.pf = "";
                    object.it = false;
                    object.m = false;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.t = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.t = options.longs === String ? "0" : 0;
                    object.pm = options.enums === String ? "POSITION_MODE_UNKNOWN" : 0;
                }
                if (message.id != null && message.hasOwnProperty("id"))
                    if (typeof message.id === "number")
                        object.id = options.longs === String ? String(message.id) : message.id;
                    else
                        object.id = options.longs === String ? $util.Long.prototype.toString.call(message.id) : options.longs === Number ? new $util.LongBits(message.id.low >>> 0, message.id.high >>> 0).toNumber() : message.id;
                if (message.s != null && message.hasOwnProperty("s"))
                    object.s = message.s;
                if (message.uid != null && message.hasOwnProperty("uid"))
                    if (typeof message.uid === "number")
                        object.uid = options.longs === String ? String(message.uid) : message.uid;
                    else
                        object.uid = options.longs === String ? $util.Long.prototype.toString.call(message.uid) : options.longs === Number ? new $util.LongBits(message.uid.low >>> 0, message.uid.high >>> 0).toNumber() : message.uid;
                if (message.oid != null && message.hasOwnProperty("oid"))
                    if (typeof message.oid === "number")
                        object.oid = options.longs === String ? String(message.oid) : message.oid;
                    else
                        object.oid = options.longs === String ? $util.Long.prototype.toString.call(message.oid) : options.longs === Number ? new $util.LongBits(message.oid.low >>> 0, message.oid.high >>> 0).toNumber() : message.oid;
                if (message.pid != null && message.hasOwnProperty("pid"))
                    if (typeof message.pid === "number")
                        object.pid = options.longs === String ? String(message.pid) : message.pid;
                    else
                        object.pid = options.longs === String ? $util.Long.prototype.toString.call(message.pid) : options.longs === Number ? new $util.LongBits(message.pid.low >>> 0, message.pid.high >>> 0).toNumber() : message.pid;
                if (message.ouid != null && message.hasOwnProperty("ouid"))
                    if (typeof message.ouid === "number")
                        object.ouid = options.longs === String ? String(message.ouid) : message.ouid;
                    else
                        object.ouid = options.longs === String ? $util.Long.prototype.toString.call(message.ouid) : options.longs === Number ? new $util.LongBits(message.ouid.low >>> 0, message.ouid.high >>> 0).toNumber() : message.ouid;
                if (message.ooid != null && message.hasOwnProperty("ooid"))
                    if (typeof message.ooid === "number")
                        object.ooid = options.longs === String ? String(message.ooid) : message.ooid;
                    else
                        object.ooid = options.longs === String ? $util.Long.prototype.toString.call(message.ooid) : options.longs === Number ? new $util.LongBits(message.ooid.low >>> 0, message.ooid.high >>> 0).toNumber() : message.ooid;
                if (message.os != null && message.hasOwnProperty("os"))
                    object.os = options.enums === String ? $root.bydfi.contract.OrderSide[message.os] === undefined ? message.os : $root.bydfi.contract.OrderSide[message.os] : message.os;
                if (message.p != null && message.hasOwnProperty("p"))
                    object.p = message.p;
                if (message.v != null && message.hasOwnProperty("v"))
                    object.v = message.v;
                if (message.fc != null && message.hasOwnProperty("fc"))
                    object.fc = message.fc;
                if (message.f != null && message.hasOwnProperty("f"))
                    object.f = message.f;
                if (message.pf != null && message.hasOwnProperty("pf"))
                    object.pf = message.pf;
                if (message.it != null && message.hasOwnProperty("it"))
                    object.it = message.it;
                if (message.m != null && message.hasOwnProperty("m"))
                    object.m = message.m;
                if (message.t != null && message.hasOwnProperty("t"))
                    if (typeof message.t === "number")
                        object.t = options.longs === String ? String(message.t) : message.t;
                    else
                        object.t = options.longs === String ? $util.Long.prototype.toString.call(message.t) : options.longs === Number ? new $util.LongBits(message.t.low >>> 0, message.t.high >>> 0).toNumber() : message.t;
                if (message.pm != null && message.hasOwnProperty("pm"))
                    object.pm = options.enums === String ? $root.bydfi.contract.PositionMode[message.pm] === undefined ? message.pm : $root.bydfi.contract.PositionMode[message.pm] : message.pm;
                return object;
            };

            MarketOrderDeal.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return MarketOrderDeal;
        })();

        contract.MarketOrderSetting = (function() {

            function MarketOrderSetting(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            MarketOrderSetting.prototype.symbol = "";
            MarketOrderSetting.prototype.level = null;
            MarketOrderSetting.prototype.maxLevel = null;
            MarketOrderSetting.prototype.priceLimitRate1 = "";
            MarketOrderSetting.prototype.priceLimitRate2 = "";
            MarketOrderSetting.prototype.threshold = null;

            var $oneOfFields;

            Object.defineProperty(MarketOrderSetting.prototype, "_level", {
                get: $util.oneOfGetter($oneOfFields = ["level"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(MarketOrderSetting.prototype, "_maxLevel", {
                get: $util.oneOfGetter($oneOfFields = ["maxLevel"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(MarketOrderSetting.prototype, "_threshold", {
                get: $util.oneOfGetter($oneOfFields = ["threshold"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            MarketOrderSetting.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.MarketOrderSetting();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.level = reader.int32();
                            break;
                        }
                    case 3: {
                            message.maxLevel = reader.int32();
                            break;
                        }
                    case 4: {
                            message.priceLimitRate1 = reader.string();
                            break;
                        }
                    case 5: {
                            message.priceLimitRate2 = reader.string();
                            break;
                        }
                    case 6: {
                            message.threshold = reader.int64();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            MarketOrderSetting.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.MarketOrderSetting)
                    return object;
                var message = new $root.bydfi.contract.MarketOrderSetting();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.level != null)
                    message.level = object.level | 0;
                if (object.maxLevel != null)
                    message.maxLevel = object.maxLevel | 0;
                if (object.priceLimitRate1 != null)
                    message.priceLimitRate1 = String(object.priceLimitRate1);
                if (object.priceLimitRate2 != null)
                    message.priceLimitRate2 = String(object.priceLimitRate2);
                if (object.threshold != null)
                    if ($util.Long)
                        (message.threshold = $util.Long.fromValue(object.threshold)).unsigned = false;
                    else if (typeof object.threshold === "string")
                        message.threshold = parseInt(object.threshold, 10);
                    else if (typeof object.threshold === "number")
                        message.threshold = object.threshold;
                    else if (typeof object.threshold === "object")
                        message.threshold = new $util.LongBits(object.threshold.low >>> 0, object.threshold.high >>> 0).toNumber();
                return message;
            };

            MarketOrderSetting.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.priceLimitRate1 = "";
                    object.priceLimitRate2 = "";
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.level != null && message.hasOwnProperty("level")) {
                    object.level = message.level;
                    if (options.oneofs)
                        object._level = "level";
                }
                if (message.maxLevel != null && message.hasOwnProperty("maxLevel")) {
                    object.maxLevel = message.maxLevel;
                    if (options.oneofs)
                        object._maxLevel = "maxLevel";
                }
                if (message.priceLimitRate1 != null && message.hasOwnProperty("priceLimitRate1"))
                    object.priceLimitRate1 = message.priceLimitRate1;
                if (message.priceLimitRate2 != null && message.hasOwnProperty("priceLimitRate2"))
                    object.priceLimitRate2 = message.priceLimitRate2;
                if (message.threshold != null && message.hasOwnProperty("threshold")) {
                    if (typeof message.threshold === "number")
                        object.threshold = options.longs === String ? String(message.threshold) : message.threshold;
                    else
                        object.threshold = options.longs === String ? $util.Long.prototype.toString.call(message.threshold) : options.longs === Number ? new $util.LongBits(message.threshold.low >>> 0, message.threshold.high >>> 0).toNumber() : message.threshold;
                    if (options.oneofs)
                        object._threshold = "threshold";
                }
                return object;
            };

            MarketOrderSetting.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return MarketOrderSetting;
        })();

        contract.MdayPush = (function() {

            function MdayPush(properties) {
                this.rewardList = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            MdayPush.prototype.activityType = "";
            MdayPush.prototype.activityId = "";
            MdayPush.prototype.eventType = "";
            MdayPush.prototype.futureTradeAmount = null;
            MdayPush.prototype.nextLevelDrawCount = null;
            MdayPush.prototype.nextLevelTotalAmount = null;
            MdayPush.prototype.maxDrawCount = null;
            MdayPush.prototype.rewardList = $util.emptyArray;

            var $oneOfFields;

            Object.defineProperty(MdayPush.prototype, "_futureTradeAmount", {
                get: $util.oneOfGetter($oneOfFields = ["futureTradeAmount"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(MdayPush.prototype, "_nextLevelDrawCount", {
                get: $util.oneOfGetter($oneOfFields = ["nextLevelDrawCount"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(MdayPush.prototype, "_nextLevelTotalAmount", {
                get: $util.oneOfGetter($oneOfFields = ["nextLevelTotalAmount"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(MdayPush.prototype, "_maxDrawCount", {
                get: $util.oneOfGetter($oneOfFields = ["maxDrawCount"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            MdayPush.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.MdayPush();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.activityType = reader.string();
                            break;
                        }
                    case 2: {
                            message.activityId = reader.string();
                            break;
                        }
                    case 3: {
                            message.eventType = reader.string();
                            break;
                        }
                    case 4: {
                            message.futureTradeAmount = reader.string();
                            break;
                        }
                    case 5: {
                            message.nextLevelDrawCount = reader.int64();
                            break;
                        }
                    case 6: {
                            message.nextLevelTotalAmount = reader.string();
                            break;
                        }
                    case 7: {
                            message.maxDrawCount = reader.bool();
                            break;
                        }
                    case 8: {
                            if (!(message.rewardList && message.rewardList.length))
                                message.rewardList = [];
                            message.rewardList.push($root.bydfi.contract.MdayReward.decode(reader, reader.uint32()));
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            MdayPush.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.MdayPush)
                    return object;
                var message = new $root.bydfi.contract.MdayPush();
                if (object.activityType != null)
                    message.activityType = String(object.activityType);
                if (object.activityId != null)
                    message.activityId = String(object.activityId);
                if (object.eventType != null)
                    message.eventType = String(object.eventType);
                if (object.futureTradeAmount != null)
                    message.futureTradeAmount = String(object.futureTradeAmount);
                if (object.nextLevelDrawCount != null)
                    if ($util.Long)
                        (message.nextLevelDrawCount = $util.Long.fromValue(object.nextLevelDrawCount)).unsigned = false;
                    else if (typeof object.nextLevelDrawCount === "string")
                        message.nextLevelDrawCount = parseInt(object.nextLevelDrawCount, 10);
                    else if (typeof object.nextLevelDrawCount === "number")
                        message.nextLevelDrawCount = object.nextLevelDrawCount;
                    else if (typeof object.nextLevelDrawCount === "object")
                        message.nextLevelDrawCount = new $util.LongBits(object.nextLevelDrawCount.low >>> 0, object.nextLevelDrawCount.high >>> 0).toNumber();
                if (object.nextLevelTotalAmount != null)
                    message.nextLevelTotalAmount = String(object.nextLevelTotalAmount);
                if (object.maxDrawCount != null)
                    message.maxDrawCount = Boolean(object.maxDrawCount);
                if (object.rewardList) {
                    if (!Array.isArray(object.rewardList))
                        throw TypeError(".bydfi.contract.MdayPush.rewardList: array expected");
                    message.rewardList = [];
                    for (var i = 0; i < object.rewardList.length; ++i) {
                        if (typeof object.rewardList[i] !== "object")
                            throw TypeError(".bydfi.contract.MdayPush.rewardList: object expected");
                        message.rewardList[i] = $root.bydfi.contract.MdayReward.fromObject(object.rewardList[i]);
                    }
                }
                return message;
            };

            MdayPush.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults)
                    object.rewardList = [];
                if (options.defaults) {
                    object.activityType = "";
                    object.activityId = "";
                    object.eventType = "";
                }
                if (message.activityType != null && message.hasOwnProperty("activityType"))
                    object.activityType = message.activityType;
                if (message.activityId != null && message.hasOwnProperty("activityId"))
                    object.activityId = message.activityId;
                if (message.eventType != null && message.hasOwnProperty("eventType"))
                    object.eventType = message.eventType;
                if (message.futureTradeAmount != null && message.hasOwnProperty("futureTradeAmount")) {
                    object.futureTradeAmount = message.futureTradeAmount;
                    if (options.oneofs)
                        object._futureTradeAmount = "futureTradeAmount";
                }
                if (message.nextLevelDrawCount != null && message.hasOwnProperty("nextLevelDrawCount")) {
                    if (typeof message.nextLevelDrawCount === "number")
                        object.nextLevelDrawCount = options.longs === String ? String(message.nextLevelDrawCount) : message.nextLevelDrawCount;
                    else
                        object.nextLevelDrawCount = options.longs === String ? $util.Long.prototype.toString.call(message.nextLevelDrawCount) : options.longs === Number ? new $util.LongBits(message.nextLevelDrawCount.low >>> 0, message.nextLevelDrawCount.high >>> 0).toNumber() : message.nextLevelDrawCount;
                    if (options.oneofs)
                        object._nextLevelDrawCount = "nextLevelDrawCount";
                }
                if (message.nextLevelTotalAmount != null && message.hasOwnProperty("nextLevelTotalAmount")) {
                    object.nextLevelTotalAmount = message.nextLevelTotalAmount;
                    if (options.oneofs)
                        object._nextLevelTotalAmount = "nextLevelTotalAmount";
                }
                if (message.maxDrawCount != null && message.hasOwnProperty("maxDrawCount")) {
                    object.maxDrawCount = message.maxDrawCount;
                    if (options.oneofs)
                        object._maxDrawCount = "maxDrawCount";
                }
                if (message.rewardList && message.rewardList.length) {
                    object.rewardList = [];
                    for (var j = 0; j < message.rewardList.length; ++j)
                        object.rewardList[j] = $root.bydfi.contract.MdayReward.toObject(message.rewardList[j], options);
                }
                return object;
            };

            MdayPush.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return MdayPush;
        })();

        contract.MdayReward = (function() {

            function MdayReward(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            MdayReward.prototype.rewardQuantity = "";
            MdayReward.prototype.rewardCurrency = "";

            MdayReward.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.MdayReward();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.rewardQuantity = reader.string();
                            break;
                        }
                    case 2: {
                            message.rewardCurrency = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            MdayReward.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.MdayReward)
                    return object;
                var message = new $root.bydfi.contract.MdayReward();
                if (object.rewardQuantity != null)
                    message.rewardQuantity = String(object.rewardQuantity);
                if (object.rewardCurrency != null)
                    message.rewardCurrency = String(object.rewardCurrency);
                return message;
            };

            MdayReward.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.rewardQuantity = "";
                    object.rewardCurrency = "";
                }
                if (message.rewardQuantity != null && message.hasOwnProperty("rewardQuantity"))
                    object.rewardQuantity = message.rewardQuantity;
                if (message.rewardCurrency != null && message.hasOwnProperty("rewardCurrency"))
                    object.rewardCurrency = message.rewardCurrency;
                return object;
            };

            MdayReward.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return MdayReward;
        })();

        contract.NotifyGeneric = (function() {

            function NotifyGeneric(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            NotifyGeneric.prototype.type = 0;
            NotifyGeneric.prototype.param = null;

            NotifyGeneric.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.NotifyGeneric();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.type = reader.int32();
                            break;
                        }
                    case 2: {
                            message.param = $root.bydfi.contract.Liquidate.decode(reader, reader.uint32());
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            NotifyGeneric.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.NotifyGeneric)
                    return object;
                var message = new $root.bydfi.contract.NotifyGeneric();
                if (object.type != null)
                    message.type = object.type | 0;
                if (object.param != null) {
                    if (typeof object.param !== "object")
                        throw TypeError(".bydfi.contract.NotifyGeneric.param: object expected");
                    message.param = $root.bydfi.contract.Liquidate.fromObject(object.param);
                }
                return message;
            };

            NotifyGeneric.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.type = 0;
                    object.param = null;
                }
                if (message.type != null && message.hasOwnProperty("type"))
                    object.type = message.type;
                if (message.param != null && message.hasOwnProperty("param"))
                    object.param = $root.bydfi.contract.Liquidate.toObject(message.param, options);
                return object;
            };

            NotifyGeneric.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return NotifyGeneric;
        })();

        contract.OpenMultiAssetsResult = (function() {

            function OpenMultiAssetsResult(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            OpenMultiAssetsResult.prototype.openMultiAssets = null;

            var $oneOfFields;

            Object.defineProperty(OpenMultiAssetsResult.prototype, "_openMultiAssets", {
                get: $util.oneOfGetter($oneOfFields = ["openMultiAssets"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            OpenMultiAssetsResult.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.OpenMultiAssetsResult();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.openMultiAssets = reader.bool();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            OpenMultiAssetsResult.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.OpenMultiAssetsResult)
                    return object;
                var message = new $root.bydfi.contract.OpenMultiAssetsResult();
                if (object.openMultiAssets != null)
                    message.openMultiAssets = Boolean(object.openMultiAssets);
                return message;
            };

            OpenMultiAssetsResult.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (message.openMultiAssets != null && message.hasOwnProperty("openMultiAssets")) {
                    object.openMultiAssets = message.openMultiAssets;
                    if (options.oneofs)
                        object._openMultiAssets = "openMultiAssets";
                }
                return object;
            };

            OpenMultiAssetsResult.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return OpenMultiAssetsResult;
        })();

        contract.OrderChange = (function() {

            function OrderChange(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            OrderChange.prototype.orderId = "";
            OrderChange.prototype.positionId = null;
            OrderChange.prototype.openType = 0;
            OrderChange.prototype.side = 0;
            OrderChange.prototype.price = null;
            OrderChange.prototype.vol = "";
            OrderChange.prototype.remainVol = "";
            OrderChange.prototype.dealAvgPrice = null;
            OrderChange.prototype.dealVol = "";
            OrderChange.prototype.state = 0;
            OrderChange.prototype.version = null;
            OrderChange.prototype.category = 0;
            OrderChange.prototype.orderType = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            OrderChange.prototype.symbol = "";
            OrderChange.prototype.orderMargin = null;
            OrderChange.prototype.takerFee = null;
            OrderChange.prototype.makerFee = null;
            OrderChange.prototype.profit = null;
            OrderChange.prototype.feeCurrency = "";
            OrderChange.prototype.usedMargin = null;
            OrderChange.prototype.leverage = null;
            OrderChange.prototype.errorCode = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            OrderChange.prototype.externalOid = null;
            OrderChange.prototype.marketOrderLevel = null;
            OrderChange.prototype.positionMode = 0;
            OrderChange.prototype.reduceOnly = null;
            OrderChange.prototype.createTime = null;
            OrderChange.prototype.updateTime = null;
            OrderChange.prototype.bboTypeNum = 0;
            OrderChange.prototype.makerFeeRate = "";
            OrderChange.prototype.takerFeeRate = "";
            OrderChange.prototype.bizSource = null;
            OrderChange.prototype.sideType = null;
            OrderChange.prototype.positionType = null;

            var $oneOfFields;

            Object.defineProperty(OrderChange.prototype, "_positionId", {
                get: $util.oneOfGetter($oneOfFields = ["positionId"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_price", {
                get: $util.oneOfGetter($oneOfFields = ["price"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_dealAvgPrice", {
                get: $util.oneOfGetter($oneOfFields = ["dealAvgPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_version", {
                get: $util.oneOfGetter($oneOfFields = ["version"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_orderMargin", {
                get: $util.oneOfGetter($oneOfFields = ["orderMargin"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_takerFee", {
                get: $util.oneOfGetter($oneOfFields = ["takerFee"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_makerFee", {
                get: $util.oneOfGetter($oneOfFields = ["makerFee"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_profit", {
                get: $util.oneOfGetter($oneOfFields = ["profit"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_usedMargin", {
                get: $util.oneOfGetter($oneOfFields = ["usedMargin"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_leverage", {
                get: $util.oneOfGetter($oneOfFields = ["leverage"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_externalOid", {
                get: $util.oneOfGetter($oneOfFields = ["externalOid"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_marketOrderLevel", {
                get: $util.oneOfGetter($oneOfFields = ["marketOrderLevel"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_reduceOnly", {
                get: $util.oneOfGetter($oneOfFields = ["reduceOnly"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_createTime", {
                get: $util.oneOfGetter($oneOfFields = ["createTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_updateTime", {
                get: $util.oneOfGetter($oneOfFields = ["updateTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_bizSource", {
                get: $util.oneOfGetter($oneOfFields = ["bizSource"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_sideType", {
                get: $util.oneOfGetter($oneOfFields = ["sideType"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderChange.prototype, "_positionType", {
                get: $util.oneOfGetter($oneOfFields = ["positionType"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            OrderChange.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.OrderChange();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.orderId = reader.string();
                            break;
                        }
                    case 2: {
                            message.positionId = reader.int64();
                            break;
                        }
                    case 3: {
                            message.openType = reader.int32();
                            break;
                        }
                    case 4: {
                            message.side = reader.int32();
                            break;
                        }
                    case 5: {
                            message.price = reader.string();
                            break;
                        }
                    case 6: {
                            message.vol = reader.string();
                            break;
                        }
                    case 7: {
                            message.remainVol = reader.string();
                            break;
                        }
                    case 8: {
                            message.dealAvgPrice = reader.string();
                            break;
                        }
                    case 9: {
                            message.dealVol = reader.string();
                            break;
                        }
                    case 10: {
                            message.state = reader.int32();
                            break;
                        }
                    case 11: {
                            message.version = reader.int64();
                            break;
                        }
                    case 12: {
                            message.category = reader.int32();
                            break;
                        }
                    case 13: {
                            message.orderType = reader.int64();
                            break;
                        }
                    case 14: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 15: {
                            message.orderMargin = reader.string();
                            break;
                        }
                    case 16: {
                            message.takerFee = reader.string();
                            break;
                        }
                    case 17: {
                            message.makerFee = reader.string();
                            break;
                        }
                    case 18: {
                            message.profit = reader.string();
                            break;
                        }
                    case 19: {
                            message.feeCurrency = reader.string();
                            break;
                        }
                    case 20: {
                            message.usedMargin = reader.string();
                            break;
                        }
                    case 21: {
                            message.leverage = reader.int32();
                            break;
                        }
                    case 22: {
                            message.errorCode = reader.int64();
                            break;
                        }
                    case 23: {
                            message.externalOid = reader.string();
                            break;
                        }
                    case 24: {
                            message.marketOrderLevel = reader.int32();
                            break;
                        }
                    case 25: {
                            message.positionMode = reader.int32();
                            break;
                        }
                    case 26: {
                            message.reduceOnly = reader.bool();
                            break;
                        }
                    case 27: {
                            message.createTime = reader.int64();
                            break;
                        }
                    case 28: {
                            message.updateTime = reader.int64();
                            break;
                        }
                    case 29: {
                            message.bboTypeNum = reader.int32();
                            break;
                        }
                    case 30: {
                            message.makerFeeRate = reader.string();
                            break;
                        }
                    case 31: {
                            message.takerFeeRate = reader.string();
                            break;
                        }
                    case 32: {
                            message.bizSource = reader.int32();
                            break;
                        }
                    case 33: {
                            message.sideType = reader.string();
                            break;
                        }
                    case 34: {
                            message.positionType = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            OrderChange.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.OrderChange)
                    return object;
                var message = new $root.bydfi.contract.OrderChange();
                if (object.orderId != null)
                    message.orderId = String(object.orderId);
                if (object.positionId != null)
                    if ($util.Long)
                        (message.positionId = $util.Long.fromValue(object.positionId)).unsigned = false;
                    else if (typeof object.positionId === "string")
                        message.positionId = parseInt(object.positionId, 10);
                    else if (typeof object.positionId === "number")
                        message.positionId = object.positionId;
                    else if (typeof object.positionId === "object")
                        message.positionId = new $util.LongBits(object.positionId.low >>> 0, object.positionId.high >>> 0).toNumber();
                if (object.openType != null)
                    message.openType = object.openType | 0;
                if (object.side != null)
                    message.side = object.side | 0;
                if (object.price != null)
                    message.price = String(object.price);
                if (object.vol != null)
                    message.vol = String(object.vol);
                if (object.remainVol != null)
                    message.remainVol = String(object.remainVol);
                if (object.dealAvgPrice != null)
                    message.dealAvgPrice = String(object.dealAvgPrice);
                if (object.dealVol != null)
                    message.dealVol = String(object.dealVol);
                if (object.state != null)
                    message.state = object.state | 0;
                if (object.version != null)
                    if ($util.Long)
                        (message.version = $util.Long.fromValue(object.version)).unsigned = false;
                    else if (typeof object.version === "string")
                        message.version = parseInt(object.version, 10);
                    else if (typeof object.version === "number")
                        message.version = object.version;
                    else if (typeof object.version === "object")
                        message.version = new $util.LongBits(object.version.low >>> 0, object.version.high >>> 0).toNumber();
                if (object.category != null)
                    message.category = object.category | 0;
                if (object.orderType != null)
                    if ($util.Long)
                        (message.orderType = $util.Long.fromValue(object.orderType)).unsigned = false;
                    else if (typeof object.orderType === "string")
                        message.orderType = parseInt(object.orderType, 10);
                    else if (typeof object.orderType === "number")
                        message.orderType = object.orderType;
                    else if (typeof object.orderType === "object")
                        message.orderType = new $util.LongBits(object.orderType.low >>> 0, object.orderType.high >>> 0).toNumber();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.orderMargin != null)
                    message.orderMargin = String(object.orderMargin);
                if (object.takerFee != null)
                    message.takerFee = String(object.takerFee);
                if (object.makerFee != null)
                    message.makerFee = String(object.makerFee);
                if (object.profit != null)
                    message.profit = String(object.profit);
                if (object.feeCurrency != null)
                    message.feeCurrency = String(object.feeCurrency);
                if (object.usedMargin != null)
                    message.usedMargin = String(object.usedMargin);
                if (object.leverage != null)
                    message.leverage = object.leverage | 0;
                if (object.errorCode != null)
                    if ($util.Long)
                        (message.errorCode = $util.Long.fromValue(object.errorCode)).unsigned = false;
                    else if (typeof object.errorCode === "string")
                        message.errorCode = parseInt(object.errorCode, 10);
                    else if (typeof object.errorCode === "number")
                        message.errorCode = object.errorCode;
                    else if (typeof object.errorCode === "object")
                        message.errorCode = new $util.LongBits(object.errorCode.low >>> 0, object.errorCode.high >>> 0).toNumber();
                if (object.externalOid != null)
                    message.externalOid = String(object.externalOid);
                if (object.marketOrderLevel != null)
                    message.marketOrderLevel = object.marketOrderLevel | 0;
                if (object.positionMode != null)
                    message.positionMode = object.positionMode | 0;
                if (object.reduceOnly != null)
                    message.reduceOnly = Boolean(object.reduceOnly);
                if (object.createTime != null)
                    if ($util.Long)
                        (message.createTime = $util.Long.fromValue(object.createTime)).unsigned = false;
                    else if (typeof object.createTime === "string")
                        message.createTime = parseInt(object.createTime, 10);
                    else if (typeof object.createTime === "number")
                        message.createTime = object.createTime;
                    else if (typeof object.createTime === "object")
                        message.createTime = new $util.LongBits(object.createTime.low >>> 0, object.createTime.high >>> 0).toNumber();
                if (object.updateTime != null)
                    if ($util.Long)
                        (message.updateTime = $util.Long.fromValue(object.updateTime)).unsigned = false;
                    else if (typeof object.updateTime === "string")
                        message.updateTime = parseInt(object.updateTime, 10);
                    else if (typeof object.updateTime === "number")
                        message.updateTime = object.updateTime;
                    else if (typeof object.updateTime === "object")
                        message.updateTime = new $util.LongBits(object.updateTime.low >>> 0, object.updateTime.high >>> 0).toNumber();
                if (object.bboTypeNum != null)
                    message.bboTypeNum = object.bboTypeNum | 0;
                if (object.makerFeeRate != null)
                    message.makerFeeRate = String(object.makerFeeRate);
                if (object.takerFeeRate != null)
                    message.takerFeeRate = String(object.takerFeeRate);
                if (object.bizSource != null)
                    message.bizSource = object.bizSource | 0;
                if (object.sideType != null)
                    message.sideType = String(object.sideType);
                if (object.positionType != null)
                    message.positionType = String(object.positionType);
                return message;
            };

            OrderChange.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.orderId = "";
                    object.openType = 0;
                    object.side = 0;
                    object.vol = "";
                    object.remainVol = "";
                    object.dealVol = "";
                    object.state = 0;
                    object.category = 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.orderType = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.orderType = options.longs === String ? "0" : 0;
                    object.symbol = "";
                    object.feeCurrency = "";
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.errorCode = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.errorCode = options.longs === String ? "0" : 0;
                    object.positionMode = 0;
                    object.bboTypeNum = 0;
                    object.makerFeeRate = "";
                    object.takerFeeRate = "";
                }
                if (message.orderId != null && message.hasOwnProperty("orderId"))
                    object.orderId = message.orderId;
                if (message.positionId != null && message.hasOwnProperty("positionId")) {
                    if (typeof message.positionId === "number")
                        object.positionId = options.longs === String ? String(message.positionId) : message.positionId;
                    else
                        object.positionId = options.longs === String ? $util.Long.prototype.toString.call(message.positionId) : options.longs === Number ? new $util.LongBits(message.positionId.low >>> 0, message.positionId.high >>> 0).toNumber() : message.positionId;
                    if (options.oneofs)
                        object._positionId = "positionId";
                }
                if (message.openType != null && message.hasOwnProperty("openType"))
                    object.openType = message.openType;
                if (message.side != null && message.hasOwnProperty("side"))
                    object.side = message.side;
                if (message.price != null && message.hasOwnProperty("price")) {
                    object.price = message.price;
                    if (options.oneofs)
                        object._price = "price";
                }
                if (message.vol != null && message.hasOwnProperty("vol"))
                    object.vol = message.vol;
                if (message.remainVol != null && message.hasOwnProperty("remainVol"))
                    object.remainVol = message.remainVol;
                if (message.dealAvgPrice != null && message.hasOwnProperty("dealAvgPrice")) {
                    object.dealAvgPrice = message.dealAvgPrice;
                    if (options.oneofs)
                        object._dealAvgPrice = "dealAvgPrice";
                }
                if (message.dealVol != null && message.hasOwnProperty("dealVol"))
                    object.dealVol = message.dealVol;
                if (message.state != null && message.hasOwnProperty("state"))
                    object.state = message.state;
                if (message.version != null && message.hasOwnProperty("version")) {
                    if (typeof message.version === "number")
                        object.version = options.longs === String ? String(message.version) : message.version;
                    else
                        object.version = options.longs === String ? $util.Long.prototype.toString.call(message.version) : options.longs === Number ? new $util.LongBits(message.version.low >>> 0, message.version.high >>> 0).toNumber() : message.version;
                    if (options.oneofs)
                        object._version = "version";
                }
                if (message.category != null && message.hasOwnProperty("category"))
                    object.category = message.category;
                if (message.orderType != null && message.hasOwnProperty("orderType"))
                    if (typeof message.orderType === "number")
                        object.orderType = options.longs === String ? String(message.orderType) : message.orderType;
                    else
                        object.orderType = options.longs === String ? $util.Long.prototype.toString.call(message.orderType) : options.longs === Number ? new $util.LongBits(message.orderType.low >>> 0, message.orderType.high >>> 0).toNumber() : message.orderType;
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.orderMargin != null && message.hasOwnProperty("orderMargin")) {
                    object.orderMargin = message.orderMargin;
                    if (options.oneofs)
                        object._orderMargin = "orderMargin";
                }
                if (message.takerFee != null && message.hasOwnProperty("takerFee")) {
                    object.takerFee = message.takerFee;
                    if (options.oneofs)
                        object._takerFee = "takerFee";
                }
                if (message.makerFee != null && message.hasOwnProperty("makerFee")) {
                    object.makerFee = message.makerFee;
                    if (options.oneofs)
                        object._makerFee = "makerFee";
                }
                if (message.profit != null && message.hasOwnProperty("profit")) {
                    object.profit = message.profit;
                    if (options.oneofs)
                        object._profit = "profit";
                }
                if (message.feeCurrency != null && message.hasOwnProperty("feeCurrency"))
                    object.feeCurrency = message.feeCurrency;
                if (message.usedMargin != null && message.hasOwnProperty("usedMargin")) {
                    object.usedMargin = message.usedMargin;
                    if (options.oneofs)
                        object._usedMargin = "usedMargin";
                }
                if (message.leverage != null && message.hasOwnProperty("leverage")) {
                    object.leverage = message.leverage;
                    if (options.oneofs)
                        object._leverage = "leverage";
                }
                if (message.errorCode != null && message.hasOwnProperty("errorCode"))
                    if (typeof message.errorCode === "number")
                        object.errorCode = options.longs === String ? String(message.errorCode) : message.errorCode;
                    else
                        object.errorCode = options.longs === String ? $util.Long.prototype.toString.call(message.errorCode) : options.longs === Number ? new $util.LongBits(message.errorCode.low >>> 0, message.errorCode.high >>> 0).toNumber() : message.errorCode;
                if (message.externalOid != null && message.hasOwnProperty("externalOid")) {
                    object.externalOid = message.externalOid;
                    if (options.oneofs)
                        object._externalOid = "externalOid";
                }
                if (message.marketOrderLevel != null && message.hasOwnProperty("marketOrderLevel")) {
                    object.marketOrderLevel = message.marketOrderLevel;
                    if (options.oneofs)
                        object._marketOrderLevel = "marketOrderLevel";
                }
                if (message.positionMode != null && message.hasOwnProperty("positionMode"))
                    object.positionMode = message.positionMode;
                if (message.reduceOnly != null && message.hasOwnProperty("reduceOnly")) {
                    object.reduceOnly = message.reduceOnly;
                    if (options.oneofs)
                        object._reduceOnly = "reduceOnly";
                }
                if (message.createTime != null && message.hasOwnProperty("createTime")) {
                    if (typeof message.createTime === "number")
                        object.createTime = options.longs === String ? String(message.createTime) : message.createTime;
                    else
                        object.createTime = options.longs === String ? $util.Long.prototype.toString.call(message.createTime) : options.longs === Number ? new $util.LongBits(message.createTime.low >>> 0, message.createTime.high >>> 0).toNumber() : message.createTime;
                    if (options.oneofs)
                        object._createTime = "createTime";
                }
                if (message.updateTime != null && message.hasOwnProperty("updateTime")) {
                    if (typeof message.updateTime === "number")
                        object.updateTime = options.longs === String ? String(message.updateTime) : message.updateTime;
                    else
                        object.updateTime = options.longs === String ? $util.Long.prototype.toString.call(message.updateTime) : options.longs === Number ? new $util.LongBits(message.updateTime.low >>> 0, message.updateTime.high >>> 0).toNumber() : message.updateTime;
                    if (options.oneofs)
                        object._updateTime = "updateTime";
                }
                if (message.bboTypeNum != null && message.hasOwnProperty("bboTypeNum"))
                    object.bboTypeNum = message.bboTypeNum;
                if (message.makerFeeRate != null && message.hasOwnProperty("makerFeeRate"))
                    object.makerFeeRate = message.makerFeeRate;
                if (message.takerFeeRate != null && message.hasOwnProperty("takerFeeRate"))
                    object.takerFeeRate = message.takerFeeRate;
                if (message.bizSource != null && message.hasOwnProperty("bizSource")) {
                    object.bizSource = message.bizSource;
                    if (options.oneofs)
                        object._bizSource = "bizSource";
                }
                if (message.sideType != null && message.hasOwnProperty("sideType")) {
                    object.sideType = message.sideType;
                    if (options.oneofs)
                        object._sideType = "sideType";
                }
                if (message.positionType != null && message.hasOwnProperty("positionType")) {
                    object.positionType = message.positionType;
                    if (options.oneofs)
                        object._positionType = "positionType";
                }
                return object;
            };

            OrderChange.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return OrderChange;
        })();

        contract.OrderChase = (function() {

            function OrderChase(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            OrderChase.prototype.ec = 0;
            OrderChase.prototype.s = "";

            OrderChase.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.OrderChase();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.ec = reader.int32();
                            break;
                        }
                    case 2: {
                            message.s = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            OrderChase.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.OrderChase)
                    return object;
                var message = new $root.bydfi.contract.OrderChase();
                if (object.ec != null)
                    message.ec = object.ec | 0;
                if (object.s != null)
                    message.s = String(object.s);
                return message;
            };

            OrderChase.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.ec = 0;
                    object.s = "";
                }
                if (message.ec != null && message.hasOwnProperty("ec"))
                    object.ec = message.ec;
                if (message.s != null && message.hasOwnProperty("s"))
                    object.s = message.s;
                return object;
            };

            OrderChase.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return OrderChase;
        })();

        contract.OrderDealDetail = (function() {

            function OrderDealDetail(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            OrderDealDetail.prototype.id = null;
            OrderDealDetail.prototype.symbol = "";
            OrderDealDetail.prototype.side = 0;
            OrderDealDetail.prototype.vol = null;
            OrderDealDetail.prototype.price = null;
            OrderDealDetail.prototype.feeCurrency = null;
            OrderDealDetail.prototype.fee = null;
            OrderDealDetail.prototype.timestamp = null;
            OrderDealDetail.prototype.profit = null;
            OrderDealDetail.prototype.taker = false;
            OrderDealDetail.prototype.category = 0;
            OrderDealDetail.prototype.orderId = "";
            OrderDealDetail.prototype.isSelf = null;
            OrderDealDetail.prototype.externalOid = null;
            OrderDealDetail.prototype.positionMode = 0;
            OrderDealDetail.prototype.reduceOnly = null;
            OrderDealDetail.prototype.opponentUid = null;

            var $oneOfFields;

            Object.defineProperty(OrderDealDetail.prototype, "_id", {
                get: $util.oneOfGetter($oneOfFields = ["id"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderDealDetail.prototype, "_vol", {
                get: $util.oneOfGetter($oneOfFields = ["vol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderDealDetail.prototype, "_price", {
                get: $util.oneOfGetter($oneOfFields = ["price"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderDealDetail.prototype, "_feeCurrency", {
                get: $util.oneOfGetter($oneOfFields = ["feeCurrency"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderDealDetail.prototype, "_fee", {
                get: $util.oneOfGetter($oneOfFields = ["fee"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderDealDetail.prototype, "_timestamp", {
                get: $util.oneOfGetter($oneOfFields = ["timestamp"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderDealDetail.prototype, "_profit", {
                get: $util.oneOfGetter($oneOfFields = ["profit"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderDealDetail.prototype, "_isSelf", {
                get: $util.oneOfGetter($oneOfFields = ["isSelf"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderDealDetail.prototype, "_externalOid", {
                get: $util.oneOfGetter($oneOfFields = ["externalOid"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderDealDetail.prototype, "_reduceOnly", {
                get: $util.oneOfGetter($oneOfFields = ["reduceOnly"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(OrderDealDetail.prototype, "_opponentUid", {
                get: $util.oneOfGetter($oneOfFields = ["opponentUid"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            OrderDealDetail.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.OrderDealDetail();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.id = reader.string();
                            break;
                        }
                    case 2: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 3: {
                            message.side = reader.int32();
                            break;
                        }
                    case 4: {
                            message.vol = reader.string();
                            break;
                        }
                    case 5: {
                            message.price = reader.string();
                            break;
                        }
                    case 6: {
                            message.feeCurrency = reader.string();
                            break;
                        }
                    case 7: {
                            message.fee = reader.string();
                            break;
                        }
                    case 8: {
                            message.timestamp = reader.int64();
                            break;
                        }
                    case 9: {
                            message.profit = reader.string();
                            break;
                        }
                    case 10: {
                            message.taker = reader.bool();
                            break;
                        }
                    case 11: {
                            message.category = reader.int32();
                            break;
                        }
                    case 12: {
                            message.orderId = reader.string();
                            break;
                        }
                    case 13: {
                            message.isSelf = reader.bool();
                            break;
                        }
                    case 14: {
                            message.externalOid = reader.string();
                            break;
                        }
                    case 15: {
                            message.positionMode = reader.int32();
                            break;
                        }
                    case 16: {
                            message.reduceOnly = reader.bool();
                            break;
                        }
                    case 17: {
                            message.opponentUid = reader.int64();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            OrderDealDetail.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.OrderDealDetail)
                    return object;
                var message = new $root.bydfi.contract.OrderDealDetail();
                if (object.id != null)
                    message.id = String(object.id);
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.side != null)
                    message.side = object.side | 0;
                if (object.vol != null)
                    message.vol = String(object.vol);
                if (object.price != null)
                    message.price = String(object.price);
                if (object.feeCurrency != null)
                    message.feeCurrency = String(object.feeCurrency);
                if (object.fee != null)
                    message.fee = String(object.fee);
                if (object.timestamp != null)
                    if ($util.Long)
                        (message.timestamp = $util.Long.fromValue(object.timestamp)).unsigned = false;
                    else if (typeof object.timestamp === "string")
                        message.timestamp = parseInt(object.timestamp, 10);
                    else if (typeof object.timestamp === "number")
                        message.timestamp = object.timestamp;
                    else if (typeof object.timestamp === "object")
                        message.timestamp = new $util.LongBits(object.timestamp.low >>> 0, object.timestamp.high >>> 0).toNumber();
                if (object.profit != null)
                    message.profit = String(object.profit);
                if (object.taker != null)
                    message.taker = Boolean(object.taker);
                if (object.category != null)
                    message.category = object.category | 0;
                if (object.orderId != null)
                    message.orderId = String(object.orderId);
                if (object.isSelf != null)
                    message.isSelf = Boolean(object.isSelf);
                if (object.externalOid != null)
                    message.externalOid = String(object.externalOid);
                if (object.positionMode != null)
                    message.positionMode = object.positionMode | 0;
                if (object.reduceOnly != null)
                    message.reduceOnly = Boolean(object.reduceOnly);
                if (object.opponentUid != null)
                    if ($util.Long)
                        (message.opponentUid = $util.Long.fromValue(object.opponentUid)).unsigned = false;
                    else if (typeof object.opponentUid === "string")
                        message.opponentUid = parseInt(object.opponentUid, 10);
                    else if (typeof object.opponentUid === "number")
                        message.opponentUid = object.opponentUid;
                    else if (typeof object.opponentUid === "object")
                        message.opponentUid = new $util.LongBits(object.opponentUid.low >>> 0, object.opponentUid.high >>> 0).toNumber();
                return message;
            };

            OrderDealDetail.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.side = 0;
                    object.taker = false;
                    object.category = 0;
                    object.orderId = "";
                    object.positionMode = 0;
                }
                if (message.id != null && message.hasOwnProperty("id")) {
                    object.id = message.id;
                    if (options.oneofs)
                        object._id = "id";
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.side != null && message.hasOwnProperty("side"))
                    object.side = message.side;
                if (message.vol != null && message.hasOwnProperty("vol")) {
                    object.vol = message.vol;
                    if (options.oneofs)
                        object._vol = "vol";
                }
                if (message.price != null && message.hasOwnProperty("price")) {
                    object.price = message.price;
                    if (options.oneofs)
                        object._price = "price";
                }
                if (message.feeCurrency != null && message.hasOwnProperty("feeCurrency")) {
                    object.feeCurrency = message.feeCurrency;
                    if (options.oneofs)
                        object._feeCurrency = "feeCurrency";
                }
                if (message.fee != null && message.hasOwnProperty("fee")) {
                    object.fee = message.fee;
                    if (options.oneofs)
                        object._fee = "fee";
                }
                if (message.timestamp != null && message.hasOwnProperty("timestamp")) {
                    if (typeof message.timestamp === "number")
                        object.timestamp = options.longs === String ? String(message.timestamp) : message.timestamp;
                    else
                        object.timestamp = options.longs === String ? $util.Long.prototype.toString.call(message.timestamp) : options.longs === Number ? new $util.LongBits(message.timestamp.low >>> 0, message.timestamp.high >>> 0).toNumber() : message.timestamp;
                    if (options.oneofs)
                        object._timestamp = "timestamp";
                }
                if (message.profit != null && message.hasOwnProperty("profit")) {
                    object.profit = message.profit;
                    if (options.oneofs)
                        object._profit = "profit";
                }
                if (message.taker != null && message.hasOwnProperty("taker"))
                    object.taker = message.taker;
                if (message.category != null && message.hasOwnProperty("category"))
                    object.category = message.category;
                if (message.orderId != null && message.hasOwnProperty("orderId"))
                    object.orderId = message.orderId;
                if (message.isSelf != null && message.hasOwnProperty("isSelf")) {
                    object.isSelf = message.isSelf;
                    if (options.oneofs)
                        object._isSelf = "isSelf";
                }
                if (message.externalOid != null && message.hasOwnProperty("externalOid")) {
                    object.externalOid = message.externalOid;
                    if (options.oneofs)
                        object._externalOid = "externalOid";
                }
                if (message.positionMode != null && message.hasOwnProperty("positionMode"))
                    object.positionMode = message.positionMode;
                if (message.reduceOnly != null && message.hasOwnProperty("reduceOnly")) {
                    object.reduceOnly = message.reduceOnly;
                    if (options.oneofs)
                        object._reduceOnly = "reduceOnly";
                }
                if (message.opponentUid != null && message.hasOwnProperty("opponentUid")) {
                    if (typeof message.opponentUid === "number")
                        object.opponentUid = options.longs === String ? String(message.opponentUid) : message.opponentUid;
                    else
                        object.opponentUid = options.longs === String ? $util.Long.prototype.toString.call(message.opponentUid) : options.longs === Number ? new $util.LongBits(message.opponentUid.low >>> 0, message.opponentUid.high >>> 0).toNumber() : message.opponentUid;
                    if (options.oneofs)
                        object._opponentUid = "opponentUid";
                }
                return object;
            };

            OrderDealDetail.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return OrderDealDetail;
        })();

        contract.PolygonLULD = (function() {

            function PolygonLULD(properties) {
                this.i = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            PolygonLULD.prototype.sym = "";
            PolygonLULD.prototype.h = "";
            PolygonLULD.prototype.l = "";
            PolygonLULD.prototype.i = $util.emptyArray;
            PolygonLULD.prototype.t = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            PolygonLULD.prototype.q = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            PolygonLULD.prototype.z = 0;

            PolygonLULD.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.PolygonLULD();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.sym = reader.string();
                            break;
                        }
                    case 2: {
                            message.h = reader.string();
                            break;
                        }
                    case 3: {
                            message.l = reader.string();
                            break;
                        }
                    case 4: {
                            if (!(message.i && message.i.length))
                                message.i = [];
                            if ((tag & 7) === 2) {
                                var end2 = reader.uint32() + reader.pos;
                                while (reader.pos < end2)
                                    message.i.push(reader.int32());
                            } else
                                message.i.push(reader.int32());
                            break;
                        }
                    case 5: {
                            message.t = reader.int64();
                            break;
                        }
                    case 6: {
                            message.q = reader.int64();
                            break;
                        }
                    case 7: {
                            message.z = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            PolygonLULD.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.PolygonLULD)
                    return object;
                var message = new $root.bydfi.contract.PolygonLULD();
                if (object.sym != null)
                    message.sym = String(object.sym);
                if (object.h != null)
                    message.h = String(object.h);
                if (object.l != null)
                    message.l = String(object.l);
                if (object.i) {
                    if (!Array.isArray(object.i))
                        throw TypeError(".bydfi.contract.PolygonLULD.i: array expected");
                    message.i = [];
                    for (var i = 0; i < object.i.length; ++i)
                        message.i[i] = object.i[i] | 0;
                }
                if (object.t != null)
                    if ($util.Long)
                        (message.t = $util.Long.fromValue(object.t)).unsigned = false;
                    else if (typeof object.t === "string")
                        message.t = parseInt(object.t, 10);
                    else if (typeof object.t === "number")
                        message.t = object.t;
                    else if (typeof object.t === "object")
                        message.t = new $util.LongBits(object.t.low >>> 0, object.t.high >>> 0).toNumber();
                if (object.q != null)
                    if ($util.Long)
                        (message.q = $util.Long.fromValue(object.q)).unsigned = false;
                    else if (typeof object.q === "string")
                        message.q = parseInt(object.q, 10);
                    else if (typeof object.q === "number")
                        message.q = object.q;
                    else if (typeof object.q === "object")
                        message.q = new $util.LongBits(object.q.low >>> 0, object.q.high >>> 0).toNumber();
                if (object.z != null)
                    message.z = object.z | 0;
                return message;
            };

            PolygonLULD.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults)
                    object.i = [];
                if (options.defaults) {
                    object.sym = "";
                    object.h = "";
                    object.l = "";
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.t = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.t = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.q = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.q = options.longs === String ? "0" : 0;
                    object.z = 0;
                }
                if (message.sym != null && message.hasOwnProperty("sym"))
                    object.sym = message.sym;
                if (message.h != null && message.hasOwnProperty("h"))
                    object.h = message.h;
                if (message.l != null && message.hasOwnProperty("l"))
                    object.l = message.l;
                if (message.i && message.i.length) {
                    object.i = [];
                    for (var j = 0; j < message.i.length; ++j)
                        object.i[j] = message.i[j];
                }
                if (message.t != null && message.hasOwnProperty("t"))
                    if (typeof message.t === "number")
                        object.t = options.longs === String ? String(message.t) : message.t;
                    else
                        object.t = options.longs === String ? $util.Long.prototype.toString.call(message.t) : options.longs === Number ? new $util.LongBits(message.t.low >>> 0, message.t.high >>> 0).toNumber() : message.t;
                if (message.q != null && message.hasOwnProperty("q"))
                    if (typeof message.q === "number")
                        object.q = options.longs === String ? String(message.q) : message.q;
                    else
                        object.q = options.longs === String ? $util.Long.prototype.toString.call(message.q) : options.longs === Number ? new $util.LongBits(message.q.low >>> 0, message.q.high >>> 0).toNumber() : message.q;
                if (message.z != null && message.hasOwnProperty("z"))
                    object.z = message.z;
                return object;
            };

            PolygonLULD.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return PolygonLULD;
        })();

        contract.PolygonQuotes = (function() {

            function PolygonQuotes(properties) {
                this.i = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            PolygonQuotes.prototype.sym = "";
            PolygonQuotes.prototype.bx = 0;
            PolygonQuotes.prototype.bp = "";
            PolygonQuotes.prototype.bs = 0;
            PolygonQuotes.prototype.ax = 0;
            PolygonQuotes.prototype.ap = "";
            PolygonQuotes.prototype.as = 0;
            PolygonQuotes.prototype.c = 0;
            PolygonQuotes.prototype.i = $util.emptyArray;
            PolygonQuotes.prototype.t = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            PolygonQuotes.prototype.q = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            PolygonQuotes.prototype.z = 0;

            PolygonQuotes.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.PolygonQuotes();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.sym = reader.string();
                            break;
                        }
                    case 2: {
                            message.bx = reader.int32();
                            break;
                        }
                    case 3: {
                            message.bp = reader.string();
                            break;
                        }
                    case 4: {
                            message.bs = reader.int32();
                            break;
                        }
                    case 5: {
                            message.ax = reader.int32();
                            break;
                        }
                    case 6: {
                            message.ap = reader.string();
                            break;
                        }
                    case 7: {
                            message.as = reader.int32();
                            break;
                        }
                    case 8: {
                            message.c = reader.int32();
                            break;
                        }
                    case 9: {
                            if (!(message.i && message.i.length))
                                message.i = [];
                            if ((tag & 7) === 2) {
                                var end2 = reader.uint32() + reader.pos;
                                while (reader.pos < end2)
                                    message.i.push(reader.int32());
                            } else
                                message.i.push(reader.int32());
                            break;
                        }
                    case 10: {
                            message.t = reader.int64();
                            break;
                        }
                    case 11: {
                            message.q = reader.int64();
                            break;
                        }
                    case 12: {
                            message.z = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            PolygonQuotes.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.PolygonQuotes)
                    return object;
                var message = new $root.bydfi.contract.PolygonQuotes();
                if (object.sym != null)
                    message.sym = String(object.sym);
                if (object.bx != null)
                    message.bx = object.bx | 0;
                if (object.bp != null)
                    message.bp = String(object.bp);
                if (object.bs != null)
                    message.bs = object.bs | 0;
                if (object.ax != null)
                    message.ax = object.ax | 0;
                if (object.ap != null)
                    message.ap = String(object.ap);
                if (object.as != null)
                    message.as = object.as | 0;
                if (object.c != null)
                    message.c = object.c | 0;
                if (object.i) {
                    if (!Array.isArray(object.i))
                        throw TypeError(".bydfi.contract.PolygonQuotes.i: array expected");
                    message.i = [];
                    for (var i = 0; i < object.i.length; ++i)
                        message.i[i] = object.i[i] | 0;
                }
                if (object.t != null)
                    if ($util.Long)
                        (message.t = $util.Long.fromValue(object.t)).unsigned = false;
                    else if (typeof object.t === "string")
                        message.t = parseInt(object.t, 10);
                    else if (typeof object.t === "number")
                        message.t = object.t;
                    else if (typeof object.t === "object")
                        message.t = new $util.LongBits(object.t.low >>> 0, object.t.high >>> 0).toNumber();
                if (object.q != null)
                    if ($util.Long)
                        (message.q = $util.Long.fromValue(object.q)).unsigned = false;
                    else if (typeof object.q === "string")
                        message.q = parseInt(object.q, 10);
                    else if (typeof object.q === "number")
                        message.q = object.q;
                    else if (typeof object.q === "object")
                        message.q = new $util.LongBits(object.q.low >>> 0, object.q.high >>> 0).toNumber();
                if (object.z != null)
                    message.z = object.z | 0;
                return message;
            };

            PolygonQuotes.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults)
                    object.i = [];
                if (options.defaults) {
                    object.sym = "";
                    object.bx = 0;
                    object.bp = "";
                    object.bs = 0;
                    object.ax = 0;
                    object.ap = "";
                    object.as = 0;
                    object.c = 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.t = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.t = options.longs === String ? "0" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.q = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.q = options.longs === String ? "0" : 0;
                    object.z = 0;
                }
                if (message.sym != null && message.hasOwnProperty("sym"))
                    object.sym = message.sym;
                if (message.bx != null && message.hasOwnProperty("bx"))
                    object.bx = message.bx;
                if (message.bp != null && message.hasOwnProperty("bp"))
                    object.bp = message.bp;
                if (message.bs != null && message.hasOwnProperty("bs"))
                    object.bs = message.bs;
                if (message.ax != null && message.hasOwnProperty("ax"))
                    object.ax = message.ax;
                if (message.ap != null && message.hasOwnProperty("ap"))
                    object.ap = message.ap;
                if (message.as != null && message.hasOwnProperty("as"))
                    object.as = message.as;
                if (message.c != null && message.hasOwnProperty("c"))
                    object.c = message.c;
                if (message.i && message.i.length) {
                    object.i = [];
                    for (var j = 0; j < message.i.length; ++j)
                        object.i[j] = message.i[j];
                }
                if (message.t != null && message.hasOwnProperty("t"))
                    if (typeof message.t === "number")
                        object.t = options.longs === String ? String(message.t) : message.t;
                    else
                        object.t = options.longs === String ? $util.Long.prototype.toString.call(message.t) : options.longs === Number ? new $util.LongBits(message.t.low >>> 0, message.t.high >>> 0).toNumber() : message.t;
                if (message.q != null && message.hasOwnProperty("q"))
                    if (typeof message.q === "number")
                        object.q = options.longs === String ? String(message.q) : message.q;
                    else
                        object.q = options.longs === String ? $util.Long.prototype.toString.call(message.q) : options.longs === Number ? new $util.LongBits(message.q.low >>> 0, message.q.high >>> 0).toNumber() : message.q;
                if (message.z != null && message.hasOwnProperty("z"))
                    object.z = message.z;
                return object;
            };

            PolygonQuotes.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return PolygonQuotes;
        })();

        contract.PositionChange = (function() {

            function PositionChange(properties) {
                this.deductFeeList = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            PositionChange.prototype.positionId = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            PositionChange.prototype.symbol = "";
            PositionChange.prototype.state = 0;
            PositionChange.prototype.holdVol = null;
            PositionChange.prototype.frozenVol = null;
            PositionChange.prototype.closeVol = null;
            PositionChange.prototype.holdAvgPrice = null;
            PositionChange.prototype.holdAvgPriceFullyScale = null;
            PositionChange.prototype.openAvgPrice = null;
            PositionChange.prototype.openAvgPriceFullyScale = null;
            PositionChange.prototype.closeAvgPrice = null;
            PositionChange.prototype.liquidatePrice = null;
            PositionChange.prototype.oim = null;
            PositionChange.prototype.im = null;
            PositionChange.prototype.mm = null;
            PositionChange.prototype.holdFee = null;
            PositionChange.prototype.realised = null;
            PositionChange.prototype.adlLevel = null;
            PositionChange.prototype.positionType = 0;
            PositionChange.prototype.openType = 0;
            PositionChange.prototype.leverage = null;
            PositionChange.prototype.autoAddIm = null;
            PositionChange.prototype.pnl = "";
            PositionChange.prototype.marginRatio = null;
            PositionChange.prototype.createTime = null;
            PositionChange.prototype.updateTime = null;
            PositionChange.prototype.version = null;
            PositionChange.prototype.newOpenAvgPrice = null;
            PositionChange.prototype.newCloseAvgPrice = null;
            PositionChange.prototype.closeProfitLoss = null;
            PositionChange.prototype.fee = null;
            PositionChange.prototype.deductFeeList = $util.emptyArray;
            PositionChange.prototype.makerFeeRate = "";
            PositionChange.prototype.takerFeeRate = "";

            var $oneOfFields;

            Object.defineProperty(PositionChange.prototype, "_holdVol", {
                get: $util.oneOfGetter($oneOfFields = ["holdVol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_frozenVol", {
                get: $util.oneOfGetter($oneOfFields = ["frozenVol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_closeVol", {
                get: $util.oneOfGetter($oneOfFields = ["closeVol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_holdAvgPrice", {
                get: $util.oneOfGetter($oneOfFields = ["holdAvgPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_holdAvgPriceFullyScale", {
                get: $util.oneOfGetter($oneOfFields = ["holdAvgPriceFullyScale"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_openAvgPrice", {
                get: $util.oneOfGetter($oneOfFields = ["openAvgPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_openAvgPriceFullyScale", {
                get: $util.oneOfGetter($oneOfFields = ["openAvgPriceFullyScale"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_closeAvgPrice", {
                get: $util.oneOfGetter($oneOfFields = ["closeAvgPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_liquidatePrice", {
                get: $util.oneOfGetter($oneOfFields = ["liquidatePrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_oim", {
                get: $util.oneOfGetter($oneOfFields = ["oim"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_im", {
                get: $util.oneOfGetter($oneOfFields = ["im"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_mm", {
                get: $util.oneOfGetter($oneOfFields = ["mm"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_holdFee", {
                get: $util.oneOfGetter($oneOfFields = ["holdFee"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_realised", {
                get: $util.oneOfGetter($oneOfFields = ["realised"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_adlLevel", {
                get: $util.oneOfGetter($oneOfFields = ["adlLevel"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_leverage", {
                get: $util.oneOfGetter($oneOfFields = ["leverage"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_autoAddIm", {
                get: $util.oneOfGetter($oneOfFields = ["autoAddIm"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_marginRatio", {
                get: $util.oneOfGetter($oneOfFields = ["marginRatio"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_createTime", {
                get: $util.oneOfGetter($oneOfFields = ["createTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_updateTime", {
                get: $util.oneOfGetter($oneOfFields = ["updateTime"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_version", {
                get: $util.oneOfGetter($oneOfFields = ["version"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_newOpenAvgPrice", {
                get: $util.oneOfGetter($oneOfFields = ["newOpenAvgPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_newCloseAvgPrice", {
                get: $util.oneOfGetter($oneOfFields = ["newCloseAvgPrice"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_closeProfitLoss", {
                get: $util.oneOfGetter($oneOfFields = ["closeProfitLoss"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(PositionChange.prototype, "_fee", {
                get: $util.oneOfGetter($oneOfFields = ["fee"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            PositionChange.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.PositionChange();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.positionId = reader.int64();
                            break;
                        }
                    case 2: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 3: {
                            message.state = reader.int32();
                            break;
                        }
                    case 4: {
                            message.holdVol = reader.string();
                            break;
                        }
                    case 5: {
                            message.frozenVol = reader.string();
                            break;
                        }
                    case 6: {
                            message.closeVol = reader.string();
                            break;
                        }
                    case 7: {
                            message.holdAvgPrice = reader.string();
                            break;
                        }
                    case 8: {
                            message.holdAvgPriceFullyScale = reader.string();
                            break;
                        }
                    case 9: {
                            message.openAvgPrice = reader.string();
                            break;
                        }
                    case 10: {
                            message.openAvgPriceFullyScale = reader.string();
                            break;
                        }
                    case 11: {
                            message.closeAvgPrice = reader.string();
                            break;
                        }
                    case 12: {
                            message.liquidatePrice = reader.string();
                            break;
                        }
                    case 13: {
                            message.oim = reader.string();
                            break;
                        }
                    case 14: {
                            message.im = reader.string();
                            break;
                        }
                    case 15: {
                            message.mm = reader.string();
                            break;
                        }
                    case 16: {
                            message.holdFee = reader.string();
                            break;
                        }
                    case 17: {
                            message.realised = reader.string();
                            break;
                        }
                    case 18: {
                            message.adlLevel = reader.int32();
                            break;
                        }
                    case 19: {
                            message.positionType = reader.int32();
                            break;
                        }
                    case 20: {
                            message.openType = reader.int32();
                            break;
                        }
                    case 21: {
                            message.leverage = reader.int32();
                            break;
                        }
                    case 22: {
                            message.autoAddIm = reader.bool();
                            break;
                        }
                    case 23: {
                            message.pnl = reader.string();
                            break;
                        }
                    case 24: {
                            message.marginRatio = reader.string();
                            break;
                        }
                    case 25: {
                            message.createTime = reader.int64();
                            break;
                        }
                    case 26: {
                            message.updateTime = reader.int64();
                            break;
                        }
                    case 27: {
                            message.version = reader.int64();
                            break;
                        }
                    case 28: {
                            message.newOpenAvgPrice = reader.string();
                            break;
                        }
                    case 29: {
                            message.newCloseAvgPrice = reader.string();
                            break;
                        }
                    case 30: {
                            message.closeProfitLoss = reader.string();
                            break;
                        }
                    case 31: {
                            message.fee = reader.string();
                            break;
                        }
                    case 32: {
                            if (!(message.deductFeeList && message.deductFeeList.length))
                                message.deductFeeList = [];
                            message.deductFeeList.push($root.bydfi.contract.PositionDeductFee.decode(reader, reader.uint32()));
                            break;
                        }
                    case 33: {
                            message.makerFeeRate = reader.string();
                            break;
                        }
                    case 34: {
                            message.takerFeeRate = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            PositionChange.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.PositionChange)
                    return object;
                var message = new $root.bydfi.contract.PositionChange();
                if (object.positionId != null)
                    if ($util.Long)
                        (message.positionId = $util.Long.fromValue(object.positionId)).unsigned = false;
                    else if (typeof object.positionId === "string")
                        message.positionId = parseInt(object.positionId, 10);
                    else if (typeof object.positionId === "number")
                        message.positionId = object.positionId;
                    else if (typeof object.positionId === "object")
                        message.positionId = new $util.LongBits(object.positionId.low >>> 0, object.positionId.high >>> 0).toNumber();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.state != null)
                    message.state = object.state | 0;
                if (object.holdVol != null)
                    message.holdVol = String(object.holdVol);
                if (object.frozenVol != null)
                    message.frozenVol = String(object.frozenVol);
                if (object.closeVol != null)
                    message.closeVol = String(object.closeVol);
                if (object.holdAvgPrice != null)
                    message.holdAvgPrice = String(object.holdAvgPrice);
                if (object.holdAvgPriceFullyScale != null)
                    message.holdAvgPriceFullyScale = String(object.holdAvgPriceFullyScale);
                if (object.openAvgPrice != null)
                    message.openAvgPrice = String(object.openAvgPrice);
                if (object.openAvgPriceFullyScale != null)
                    message.openAvgPriceFullyScale = String(object.openAvgPriceFullyScale);
                if (object.closeAvgPrice != null)
                    message.closeAvgPrice = String(object.closeAvgPrice);
                if (object.liquidatePrice != null)
                    message.liquidatePrice = String(object.liquidatePrice);
                if (object.oim != null)
                    message.oim = String(object.oim);
                if (object.im != null)
                    message.im = String(object.im);
                if (object.mm != null)
                    message.mm = String(object.mm);
                if (object.holdFee != null)
                    message.holdFee = String(object.holdFee);
                if (object.realised != null)
                    message.realised = String(object.realised);
                if (object.adlLevel != null)
                    message.adlLevel = object.adlLevel | 0;
                if (object.positionType != null)
                    message.positionType = object.positionType | 0;
                if (object.openType != null)
                    message.openType = object.openType | 0;
                if (object.leverage != null)
                    message.leverage = object.leverage | 0;
                if (object.autoAddIm != null)
                    message.autoAddIm = Boolean(object.autoAddIm);
                if (object.pnl != null)
                    message.pnl = String(object.pnl);
                if (object.marginRatio != null)
                    message.marginRatio = String(object.marginRatio);
                if (object.createTime != null)
                    if ($util.Long)
                        (message.createTime = $util.Long.fromValue(object.createTime)).unsigned = false;
                    else if (typeof object.createTime === "string")
                        message.createTime = parseInt(object.createTime, 10);
                    else if (typeof object.createTime === "number")
                        message.createTime = object.createTime;
                    else if (typeof object.createTime === "object")
                        message.createTime = new $util.LongBits(object.createTime.low >>> 0, object.createTime.high >>> 0).toNumber();
                if (object.updateTime != null)
                    if ($util.Long)
                        (message.updateTime = $util.Long.fromValue(object.updateTime)).unsigned = false;
                    else if (typeof object.updateTime === "string")
                        message.updateTime = parseInt(object.updateTime, 10);
                    else if (typeof object.updateTime === "number")
                        message.updateTime = object.updateTime;
                    else if (typeof object.updateTime === "object")
                        message.updateTime = new $util.LongBits(object.updateTime.low >>> 0, object.updateTime.high >>> 0).toNumber();
                if (object.version != null)
                    if ($util.Long)
                        (message.version = $util.Long.fromValue(object.version)).unsigned = false;
                    else if (typeof object.version === "string")
                        message.version = parseInt(object.version, 10);
                    else if (typeof object.version === "number")
                        message.version = object.version;
                    else if (typeof object.version === "object")
                        message.version = new $util.LongBits(object.version.low >>> 0, object.version.high >>> 0).toNumber();
                if (object.newOpenAvgPrice != null)
                    message.newOpenAvgPrice = String(object.newOpenAvgPrice);
                if (object.newCloseAvgPrice != null)
                    message.newCloseAvgPrice = String(object.newCloseAvgPrice);
                if (object.closeProfitLoss != null)
                    message.closeProfitLoss = String(object.closeProfitLoss);
                if (object.fee != null)
                    message.fee = String(object.fee);
                if (object.deductFeeList) {
                    if (!Array.isArray(object.deductFeeList))
                        throw TypeError(".bydfi.contract.PositionChange.deductFeeList: array expected");
                    message.deductFeeList = [];
                    for (var i = 0; i < object.deductFeeList.length; ++i) {
                        if (typeof object.deductFeeList[i] !== "object")
                            throw TypeError(".bydfi.contract.PositionChange.deductFeeList: object expected");
                        message.deductFeeList[i] = $root.bydfi.contract.PositionDeductFee.fromObject(object.deductFeeList[i]);
                    }
                }
                if (object.makerFeeRate != null)
                    message.makerFeeRate = String(object.makerFeeRate);
                if (object.takerFeeRate != null)
                    message.takerFeeRate = String(object.takerFeeRate);
                return message;
            };

            PositionChange.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults)
                    object.deductFeeList = [];
                if (options.defaults) {
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.positionId = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.positionId = options.longs === String ? "0" : 0;
                    object.symbol = "";
                    object.state = 0;
                    object.positionType = 0;
                    object.openType = 0;
                    object.pnl = "";
                    object.makerFeeRate = "";
                    object.takerFeeRate = "";
                }
                if (message.positionId != null && message.hasOwnProperty("positionId"))
                    if (typeof message.positionId === "number")
                        object.positionId = options.longs === String ? String(message.positionId) : message.positionId;
                    else
                        object.positionId = options.longs === String ? $util.Long.prototype.toString.call(message.positionId) : options.longs === Number ? new $util.LongBits(message.positionId.low >>> 0, message.positionId.high >>> 0).toNumber() : message.positionId;
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.state != null && message.hasOwnProperty("state"))
                    object.state = message.state;
                if (message.holdVol != null && message.hasOwnProperty("holdVol")) {
                    object.holdVol = message.holdVol;
                    if (options.oneofs)
                        object._holdVol = "holdVol";
                }
                if (message.frozenVol != null && message.hasOwnProperty("frozenVol")) {
                    object.frozenVol = message.frozenVol;
                    if (options.oneofs)
                        object._frozenVol = "frozenVol";
                }
                if (message.closeVol != null && message.hasOwnProperty("closeVol")) {
                    object.closeVol = message.closeVol;
                    if (options.oneofs)
                        object._closeVol = "closeVol";
                }
                if (message.holdAvgPrice != null && message.hasOwnProperty("holdAvgPrice")) {
                    object.holdAvgPrice = message.holdAvgPrice;
                    if (options.oneofs)
                        object._holdAvgPrice = "holdAvgPrice";
                }
                if (message.holdAvgPriceFullyScale != null && message.hasOwnProperty("holdAvgPriceFullyScale")) {
                    object.holdAvgPriceFullyScale = message.holdAvgPriceFullyScale;
                    if (options.oneofs)
                        object._holdAvgPriceFullyScale = "holdAvgPriceFullyScale";
                }
                if (message.openAvgPrice != null && message.hasOwnProperty("openAvgPrice")) {
                    object.openAvgPrice = message.openAvgPrice;
                    if (options.oneofs)
                        object._openAvgPrice = "openAvgPrice";
                }
                if (message.openAvgPriceFullyScale != null && message.hasOwnProperty("openAvgPriceFullyScale")) {
                    object.openAvgPriceFullyScale = message.openAvgPriceFullyScale;
                    if (options.oneofs)
                        object._openAvgPriceFullyScale = "openAvgPriceFullyScale";
                }
                if (message.closeAvgPrice != null && message.hasOwnProperty("closeAvgPrice")) {
                    object.closeAvgPrice = message.closeAvgPrice;
                    if (options.oneofs)
                        object._closeAvgPrice = "closeAvgPrice";
                }
                if (message.liquidatePrice != null && message.hasOwnProperty("liquidatePrice")) {
                    object.liquidatePrice = message.liquidatePrice;
                    if (options.oneofs)
                        object._liquidatePrice = "liquidatePrice";
                }
                if (message.oim != null && message.hasOwnProperty("oim")) {
                    object.oim = message.oim;
                    if (options.oneofs)
                        object._oim = "oim";
                }
                if (message.im != null && message.hasOwnProperty("im")) {
                    object.im = message.im;
                    if (options.oneofs)
                        object._im = "im";
                }
                if (message.mm != null && message.hasOwnProperty("mm")) {
                    object.mm = message.mm;
                    if (options.oneofs)
                        object._mm = "mm";
                }
                if (message.holdFee != null && message.hasOwnProperty("holdFee")) {
                    object.holdFee = message.holdFee;
                    if (options.oneofs)
                        object._holdFee = "holdFee";
                }
                if (message.realised != null && message.hasOwnProperty("realised")) {
                    object.realised = message.realised;
                    if (options.oneofs)
                        object._realised = "realised";
                }
                if (message.adlLevel != null && message.hasOwnProperty("adlLevel")) {
                    object.adlLevel = message.adlLevel;
                    if (options.oneofs)
                        object._adlLevel = "adlLevel";
                }
                if (message.positionType != null && message.hasOwnProperty("positionType"))
                    object.positionType = message.positionType;
                if (message.openType != null && message.hasOwnProperty("openType"))
                    object.openType = message.openType;
                if (message.leverage != null && message.hasOwnProperty("leverage")) {
                    object.leverage = message.leverage;
                    if (options.oneofs)
                        object._leverage = "leverage";
                }
                if (message.autoAddIm != null && message.hasOwnProperty("autoAddIm")) {
                    object.autoAddIm = message.autoAddIm;
                    if (options.oneofs)
                        object._autoAddIm = "autoAddIm";
                }
                if (message.pnl != null && message.hasOwnProperty("pnl"))
                    object.pnl = message.pnl;
                if (message.marginRatio != null && message.hasOwnProperty("marginRatio")) {
                    object.marginRatio = message.marginRatio;
                    if (options.oneofs)
                        object._marginRatio = "marginRatio";
                }
                if (message.createTime != null && message.hasOwnProperty("createTime")) {
                    if (typeof message.createTime === "number")
                        object.createTime = options.longs === String ? String(message.createTime) : message.createTime;
                    else
                        object.createTime = options.longs === String ? $util.Long.prototype.toString.call(message.createTime) : options.longs === Number ? new $util.LongBits(message.createTime.low >>> 0, message.createTime.high >>> 0).toNumber() : message.createTime;
                    if (options.oneofs)
                        object._createTime = "createTime";
                }
                if (message.updateTime != null && message.hasOwnProperty("updateTime")) {
                    if (typeof message.updateTime === "number")
                        object.updateTime = options.longs === String ? String(message.updateTime) : message.updateTime;
                    else
                        object.updateTime = options.longs === String ? $util.Long.prototype.toString.call(message.updateTime) : options.longs === Number ? new $util.LongBits(message.updateTime.low >>> 0, message.updateTime.high >>> 0).toNumber() : message.updateTime;
                    if (options.oneofs)
                        object._updateTime = "updateTime";
                }
                if (message.version != null && message.hasOwnProperty("version")) {
                    if (typeof message.version === "number")
                        object.version = options.longs === String ? String(message.version) : message.version;
                    else
                        object.version = options.longs === String ? $util.Long.prototype.toString.call(message.version) : options.longs === Number ? new $util.LongBits(message.version.low >>> 0, message.version.high >>> 0).toNumber() : message.version;
                    if (options.oneofs)
                        object._version = "version";
                }
                if (message.newOpenAvgPrice != null && message.hasOwnProperty("newOpenAvgPrice")) {
                    object.newOpenAvgPrice = message.newOpenAvgPrice;
                    if (options.oneofs)
                        object._newOpenAvgPrice = "newOpenAvgPrice";
                }
                if (message.newCloseAvgPrice != null && message.hasOwnProperty("newCloseAvgPrice")) {
                    object.newCloseAvgPrice = message.newCloseAvgPrice;
                    if (options.oneofs)
                        object._newCloseAvgPrice = "newCloseAvgPrice";
                }
                if (message.closeProfitLoss != null && message.hasOwnProperty("closeProfitLoss")) {
                    object.closeProfitLoss = message.closeProfitLoss;
                    if (options.oneofs)
                        object._closeProfitLoss = "closeProfitLoss";
                }
                if (message.fee != null && message.hasOwnProperty("fee")) {
                    object.fee = message.fee;
                    if (options.oneofs)
                        object._fee = "fee";
                }
                if (message.deductFeeList && message.deductFeeList.length) {
                    object.deductFeeList = [];
                    for (var j = 0; j < message.deductFeeList.length; ++j)
                        object.deductFeeList[j] = $root.bydfi.contract.PositionDeductFee.toObject(message.deductFeeList[j], options);
                }
                if (message.makerFeeRate != null && message.hasOwnProperty("makerFeeRate"))
                    object.makerFeeRate = message.makerFeeRate;
                if (message.takerFeeRate != null && message.hasOwnProperty("takerFeeRate"))
                    object.takerFeeRate = message.takerFeeRate;
                return object;
            };

            PositionChange.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return PositionChange;
        })();

        contract.PositionDeductFee = (function() {

            function PositionDeductFee(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            PositionDeductFee.prototype.currency = "";
            PositionDeductFee.prototype.deductFee = "";
            PositionDeductFee.prototype.convertSettleFee = "";

            PositionDeductFee.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.PositionDeductFee();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.currency = reader.string();
                            break;
                        }
                    case 2: {
                            message.deductFee = reader.string();
                            break;
                        }
                    case 3: {
                            message.convertSettleFee = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            PositionDeductFee.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.PositionDeductFee)
                    return object;
                var message = new $root.bydfi.contract.PositionDeductFee();
                if (object.currency != null)
                    message.currency = String(object.currency);
                if (object.deductFee != null)
                    message.deductFee = String(object.deductFee);
                if (object.convertSettleFee != null)
                    message.convertSettleFee = String(object.convertSettleFee);
                return message;
            };

            PositionDeductFee.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.currency = "";
                    object.deductFee = "";
                    object.convertSettleFee = "";
                }
                if (message.currency != null && message.hasOwnProperty("currency"))
                    object.currency = message.currency;
                if (message.deductFee != null && message.hasOwnProperty("deductFee"))
                    object.deductFee = message.deductFee;
                if (message.convertSettleFee != null && message.hasOwnProperty("convertSettleFee"))
                    object.convertSettleFee = message.convertSettleFee;
                return object;
            };

            PositionDeductFee.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return PositionDeductFee;
        })();

        contract.PositionModeResult = (function() {

            function PositionModeResult(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            PositionModeResult.prototype.positionMode = 0;

            PositionModeResult.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.PositionModeResult();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.positionMode = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            PositionModeResult.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.PositionModeResult)
                    return object;
                var message = new $root.bydfi.contract.PositionModeResult();
                if (object.positionMode != null)
                    message.positionMode = object.positionMode | 0;
                return message;
            };

            PositionModeResult.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults)
                    object.positionMode = 0;
                if (message.positionMode != null && message.hasOwnProperty("positionMode"))
                    object.positionMode = message.positionMode;
                return object;
            };

            PositionModeResult.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return PositionModeResult;
        })();

        contract.PositionReverseChange = (function() {

            function PositionReverseChange(properties) {
                this.extend = {};
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            PositionReverseChange.prototype.contractId = 0;
            PositionReverseChange.prototype.positionId = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            PositionReverseChange.prototype.state = 0;
            PositionReverseChange.prototype.errorCode = null;
            PositionReverseChange.prototype.extend = $util.emptyObject;

            var $oneOfFields;

            Object.defineProperty(PositionReverseChange.prototype, "_errorCode", {
                get: $util.oneOfGetter($oneOfFields = ["errorCode"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            PositionReverseChange.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.PositionReverseChange(), key, value;
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.contractId = reader.int32();
                            break;
                        }
                    case 2: {
                            message.positionId = reader.int64();
                            break;
                        }
                    case 3: {
                            message.state = reader.int32();
                            break;
                        }
                    case 4: {
                            message.errorCode = reader.int32();
                            break;
                        }
                    case 5: {
                            if (message.extend === $util.emptyObject)
                                message.extend = {};
                            var end2 = reader.uint32() + reader.pos;
                            key = "";
                            value = "";
                            while (reader.pos < end2) {
                                var tag2 = reader.uint32();
                                switch (tag2 >>> 3) {
                                case 1:
                                    key = reader.string();
                                    break;
                                case 2:
                                    value = reader.string();
                                    break;
                                default:
                                    reader.skipType(tag2 & 7);
                                    break;
                                }
                            }
                            message.extend[key] = value;
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            PositionReverseChange.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.PositionReverseChange)
                    return object;
                var message = new $root.bydfi.contract.PositionReverseChange();
                if (object.contractId != null)
                    message.contractId = object.contractId | 0;
                if (object.positionId != null)
                    if ($util.Long)
                        (message.positionId = $util.Long.fromValue(object.positionId)).unsigned = false;
                    else if (typeof object.positionId === "string")
                        message.positionId = parseInt(object.positionId, 10);
                    else if (typeof object.positionId === "number")
                        message.positionId = object.positionId;
                    else if (typeof object.positionId === "object")
                        message.positionId = new $util.LongBits(object.positionId.low >>> 0, object.positionId.high >>> 0).toNumber();
                if (object.state != null)
                    message.state = object.state | 0;
                if (object.errorCode != null)
                    message.errorCode = object.errorCode | 0;
                if (object.extend) {
                    if (typeof object.extend !== "object")
                        throw TypeError(".bydfi.contract.PositionReverseChange.extend: object expected");
                    message.extend = {};
                    for (var keys = Object.keys(object.extend), i = 0; i < keys.length; ++i)
                        message.extend[keys[i]] = String(object.extend[keys[i]]);
                }
                return message;
            };

            PositionReverseChange.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.objects || options.defaults)
                    object.extend = {};
                if (options.defaults) {
                    object.contractId = 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.positionId = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.positionId = options.longs === String ? "0" : 0;
                    object.state = 0;
                }
                if (message.contractId != null && message.hasOwnProperty("contractId"))
                    object.contractId = message.contractId;
                if (message.positionId != null && message.hasOwnProperty("positionId"))
                    if (typeof message.positionId === "number")
                        object.positionId = options.longs === String ? String(message.positionId) : message.positionId;
                    else
                        object.positionId = options.longs === String ? $util.Long.prototype.toString.call(message.positionId) : options.longs === Number ? new $util.LongBits(message.positionId.low >>> 0, message.positionId.high >>> 0).toNumber() : message.positionId;
                if (message.state != null && message.hasOwnProperty("state"))
                    object.state = message.state;
                if (message.errorCode != null && message.hasOwnProperty("errorCode")) {
                    object.errorCode = message.errorCode;
                    if (options.oneofs)
                        object._errorCode = "errorCode";
                }
                var keys2;
                if (message.extend && (keys2 = Object.keys(message.extend)).length) {
                    object.extend = {};
                    for (var j = 0; j < keys2.length; ++j)
                        object.extend[keys2[j]] = message.extend[keys2[j]];
                }
                return object;
            };

            PositionReverseChange.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return PositionReverseChange;
        })();

        contract.NotifyType = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "NOTIFY_TYPE_UNKNOWN"] = 0;
            values[valuesById[1] = "NOTIFY_TYPE_LIQUIDATE"] = 1;
            return values;
        })();

        contract.Interval = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "UNKNOWN"] = 0;
            values[valuesById[1] = "Second1"] = 1;
            values[valuesById[2] = "Min1"] = 2;
            values[valuesById[3] = "Min5"] = 3;
            values[valuesById[4] = "Min15"] = 4;
            values[valuesById[5] = "Min30"] = 5;
            values[valuesById[6] = "Min60"] = 6;
            values[valuesById[7] = "Hour4"] = 7;
            values[valuesById[8] = "Hour8"] = 8;
            values[valuesById[9] = "Day1"] = 9;
            values[valuesById[10] = "Week1"] = 10;
            values[valuesById[11] = "Month1"] = 11;
            return values;
        })();

        contract.Origin = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "ORIGIN_UNKNOWN"] = 0;
            values[valuesById[1] = "APP"] = 1;
            values[valuesById[2] = "WEB"] = 2;
            values[valuesById[3] = "OPENAPI"] = 3;
            values[valuesById[4] = "WATCH"] = 4;
            return values;
        })();

        contract.OrderSide = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "ORDER_SIDE_UNKNOWN"] = 0;
            values[valuesById[1] = "BID_OPEN_LONG"] = 1;
            values[valuesById[2] = "BID_CLOSE_SHORT"] = 2;
            values[valuesById[3] = "ASK_OPEN_SHORT"] = 3;
            values[valuesById[4] = "ASK_CLOSE_LONG"] = 4;
            return values;
        })();

        contract.OrderCategory = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "ORDER_CATEGORY_UNKNOWN"] = 0;
            values[valuesById[1] = "LIMIT"] = 1;
            values[valuesById[2] = "DELEGATE"] = 2;
            values[valuesById[3] = "LIQUIDATE"] = 3;
            values[valuesById[4] = "ADL"] = 4;
            values[valuesById[5] = "DELIVERY"] = 5;
            values[valuesById[6] = "LIQUIDATE_HEDGE"] = 6;
            return values;
        })();

        contract.PositionMode = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "POSITION_MODE_UNKNOWN"] = 0;
            values[valuesById[1] = "HEDGE_MODE"] = 1;
            values[valuesById[2] = "ONE_WAY_MODE"] = 2;
            return values;
        })();

        contract.TriggerType = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "TRIGGER_TYPE_UNKNOWN"] = 0;
            values[valuesById[1] = "TRIGGER_TYPE_GE"] = 1;
            values[valuesById[2] = "TRIGGER_TYPE_LE"] = 2;
            return values;
        })();

        contract.PositionOpenType = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "POSITION_OPEN_TYPE_UNKNOWN"] = 0;
            values[valuesById[1] = "POSITION_OPEN_TYPE_ISOLATED"] = 1;
            values[valuesById[2] = "POSITION_OPEN_TYPE_CROSS_MARGIN"] = 2;
            values[valuesById[3] = "POSITION_OPEN_TYPE_ALL"] = 3;
            return values;
        })();

        contract.Trend = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "TREND_TYPE_UNKNOWN"] = 0;
            values[valuesById[1] = "TREND_TYPE_LATEST_PRICE"] = 1;
            values[valuesById[2] = "TREND_TYPE_FAIR_PRICE"] = 2;
            values[valuesById[3] = "TREND_TYPE_INDEX_PRICE"] = 3;
            return values;
        })();

        contract.OrderType = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "ORDER_TYPE_UNKNOWN"] = 0;
            values[valuesById[1] = "ORDER_TYPE_LIMIT"] = 1;
            values[valuesById[2] = "ORDER_TYPE_POST_ONLY"] = 2;
            values[valuesById[3] = "ORDER_TYPE_IMMEDIATE_OR_CANCEL"] = 3;
            values[valuesById[4] = "ORDER_TYPE_FILL_OR_KILL"] = 4;
            values[valuesById[5] = "ORDER_TYPE_MARKET"] = 5;
            values[valuesById[6] = "ORDER_TYPE_MARKET_LIMIT"] = 6;
            return values;
        })();

        contract.TriggerOrderState = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "TRIGGER_ORDER_STATE_UNKNOWN"] = 0;
            values[valuesById[1] = "TRIGGER_ORDER_STATE_NEW"] = 1;
            values[valuesById[2] = "TRIGGER_ORDER_STATE_CANCELED"] = 2;
            values[valuesById[3] = "TRIGGER_ORDER_STATE_EXECUTED"] = 3;
            values[valuesById[4] = "TRIGGER_ORDER_STATE_EXPIRE"] = 4;
            values[valuesById[5] = "TRIGGER_ORDER_STATE_FAILED"] = 5;
            return values;
        })();

        contract.PositionState = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "POSITION_STATE_UNKNOWN"] = 0;
            values[valuesById[1] = "POSITION_STATE_HOLDING"] = 1;
            values[valuesById[2] = "POSITION_STATE_DELEGATE"] = 2;
            values[valuesById[3] = "POSITION_STATE_CLOSED"] = 3;
            return values;
        })();

        contract.PositionType = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "POSITION_TYPE_UNKNOWN"] = 0;
            values[valuesById[1] = "POSITION_TYPE_LONG"] = 1;
            values[valuesById[2] = "POSITION_TYPE_SHORT"] = 2;
            return values;
        })();

        contract.RiskLimitType = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "RISKLIMIT_TYPE_UNKNOWN"] = 0;
            values[valuesById[1] = "BY_VOLUME"] = 1;
            values[valuesById[2] = "BY_VALUE"] = 2;
            return values;
        })();

        contract.TriggerSide = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "TRIGGER_SIDE_UNKNOWN"] = 0;
            values[valuesById[1] = "TRIGGER_SIDE_STOP_LOSS"] = 1;
            values[valuesById[2] = "TRIGGER_SIDE_TAKE_PROFIT"] = 2;
            return values;
        })();

        contract.StopPlanOrderVolType = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "VOL_TYPE_UNKNOWN"] = 0;
            values[valuesById[1] = "VOL_TYPE_IN_BATCHES"] = 1;
            values[valuesById[2] = "VOL_TYPE_ALL_POSITION"] = 2;
            return values;
        })();

        contract.StopPlanOrderReverseType = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "REVERSE_TYPE_UNKNOWN"] = 0;
            values[valuesById[1] = "REVERSE_TYPE_YES"] = 1;
            values[valuesById[2] = "REVERSE_TYPE_NO"] = 2;
            return values;
        })();

        contract.BackType = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "BACK_TYPE_UNKNOWN"] = 0;
            values[valuesById[1] = "BACK_TYPE_RATE"] = 1;
            values[valuesById[2] = "BACK_TYPE_VALUE"] = 2;
            return values;
        })();

        contract.TrackOrderState = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "TRACK_ORDER_STATE_INIT"] = 0;
            values[valuesById[1] = "TRACK_ORDER_STATE_ACTIVE"] = 1;
            values[valuesById[2] = "TRACK_ORDER_STATE_SUCCESS"] = 2;
            values[valuesById[3] = "TRACK_ORDER_STATE_FAIL"] = 3;
            values[valuesById[4] = "TRACK_ORDER_STATE_CANCEL"] = 4;
            return values;
        })();

        contract.OrderTypeBbo = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "ORDER_TYPE_BBO_UNKNOWN"] = 0;
            values[valuesById[1] = "ORDER_TYPE_BBOR1"] = 1;
            values[valuesById[2] = "ORDER_TYPE_BBOR5"] = 2;
            values[valuesById[3] = "ORDER_TYPE_BBOS1"] = 3;
            values[valuesById[4] = "ORDER_TYPE_BBOS5"] = 4;
            return values;
        })();

        contract.RiskLimitMode = (function() {
            var valuesById = {}, values = Object.create(valuesById);
            values[valuesById[0] = "RISK_LIMIT_MODE_UNKNOWN"] = 0;
            values[valuesById[1] = "INCREASE"] = 1;
            values[valuesById[2] = "CUSTOM"] = 2;
            return values;
        })();

        contract.RiskLimit = (function() {

            function RiskLimit(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            RiskLimit.prototype.level = null;
            RiskLimit.prototype.maxVol = null;
            RiskLimit.prototype.mmr = null;
            RiskLimit.prototype.imr = null;
            RiskLimit.prototype.maxLeverage = null;

            var $oneOfFields;

            Object.defineProperty(RiskLimit.prototype, "_level", {
                get: $util.oneOfGetter($oneOfFields = ["level"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(RiskLimit.prototype, "_maxVol", {
                get: $util.oneOfGetter($oneOfFields = ["maxVol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(RiskLimit.prototype, "_mmr", {
                get: $util.oneOfGetter($oneOfFields = ["mmr"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(RiskLimit.prototype, "_imr", {
                get: $util.oneOfGetter($oneOfFields = ["imr"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(RiskLimit.prototype, "_maxLeverage", {
                get: $util.oneOfGetter($oneOfFields = ["maxLeverage"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            RiskLimit.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.RiskLimit();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.level = reader.int32();
                            break;
                        }
                    case 2: {
                            message.maxVol = reader.string();
                            break;
                        }
                    case 3: {
                            message.mmr = reader.string();
                            break;
                        }
                    case 4: {
                            message.imr = reader.string();
                            break;
                        }
                    case 5: {
                            message.maxLeverage = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            RiskLimit.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.RiskLimit)
                    return object;
                var message = new $root.bydfi.contract.RiskLimit();
                if (object.level != null)
                    message.level = object.level | 0;
                if (object.maxVol != null)
                    message.maxVol = String(object.maxVol);
                if (object.mmr != null)
                    message.mmr = String(object.mmr);
                if (object.imr != null)
                    message.imr = String(object.imr);
                if (object.maxLeverage != null)
                    message.maxLeverage = object.maxLeverage | 0;
                return message;
            };

            RiskLimit.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (message.level != null && message.hasOwnProperty("level")) {
                    object.level = message.level;
                    if (options.oneofs)
                        object._level = "level";
                }
                if (message.maxVol != null && message.hasOwnProperty("maxVol")) {
                    object.maxVol = message.maxVol;
                    if (options.oneofs)
                        object._maxVol = "maxVol";
                }
                if (message.mmr != null && message.hasOwnProperty("mmr")) {
                    object.mmr = message.mmr;
                    if (options.oneofs)
                        object._mmr = "mmr";
                }
                if (message.imr != null && message.hasOwnProperty("imr")) {
                    object.imr = message.imr;
                    if (options.oneofs)
                        object._imr = "imr";
                }
                if (message.maxLeverage != null && message.hasOwnProperty("maxLeverage")) {
                    object.maxLeverage = message.maxLeverage;
                    if (options.oneofs)
                        object._maxLeverage = "maxLeverage";
                }
                return object;
            };

            RiskLimit.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return RiskLimit;
        })();

        contract.SpotEarnAssetAddMargin = (function() {

            function SpotEarnAssetAddMargin(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            SpotEarnAssetAddMargin.prototype.titleCode = "";
            SpotEarnAssetAddMargin.prototype.textCode = null;
            SpotEarnAssetAddMargin.prototype.symbol = null;
            SpotEarnAssetAddMargin.prototype.side = null;
            SpotEarnAssetAddMargin.prototype.type = 0;

            var $oneOfFields;

            Object.defineProperty(SpotEarnAssetAddMargin.prototype, "_textCode", {
                get: $util.oneOfGetter($oneOfFields = ["textCode"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(SpotEarnAssetAddMargin.prototype, "_symbol", {
                get: $util.oneOfGetter($oneOfFields = ["symbol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(SpotEarnAssetAddMargin.prototype, "_side", {
                get: $util.oneOfGetter($oneOfFields = ["side"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            SpotEarnAssetAddMargin.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.SpotEarnAssetAddMargin();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.titleCode = reader.string();
                            break;
                        }
                    case 2: {
                            message.textCode = reader.string();
                            break;
                        }
                    case 3: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 4: {
                            message.side = reader.int32();
                            break;
                        }
                    case 5: {
                            message.type = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            SpotEarnAssetAddMargin.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.SpotEarnAssetAddMargin)
                    return object;
                var message = new $root.bydfi.contract.SpotEarnAssetAddMargin();
                if (object.titleCode != null)
                    message.titleCode = String(object.titleCode);
                if (object.textCode != null)
                    message.textCode = String(object.textCode);
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.side != null)
                    message.side = object.side | 0;
                if (object.type != null)
                    message.type = object.type | 0;
                return message;
            };

            SpotEarnAssetAddMargin.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.titleCode = "";
                    object.type = 0;
                }
                if (message.titleCode != null && message.hasOwnProperty("titleCode"))
                    object.titleCode = message.titleCode;
                if (message.textCode != null && message.hasOwnProperty("textCode")) {
                    object.textCode = message.textCode;
                    if (options.oneofs)
                        object._textCode = "textCode";
                }
                if (message.symbol != null && message.hasOwnProperty("symbol")) {
                    object.symbol = message.symbol;
                    if (options.oneofs)
                        object._symbol = "symbol";
                }
                if (message.side != null && message.hasOwnProperty("side")) {
                    object.side = message.side;
                    if (options.oneofs)
                        object._side = "side";
                }
                if (message.type != null && message.hasOwnProperty("type"))
                    object.type = message.type;
                return object;
            };

            SpotEarnAssetAddMargin.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return SpotEarnAssetAddMargin;
        })();

        contract.SpotEarnAssetCreateOrder = (function() {

            function SpotEarnAssetCreateOrder(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            SpotEarnAssetCreateOrder.prototype.titleCode = "";
            SpotEarnAssetCreateOrder.prototype.textCode = null;
            SpotEarnAssetCreateOrder.prototype.symbol = null;
            SpotEarnAssetCreateOrder.prototype.side = null;
            SpotEarnAssetCreateOrder.prototype.type = 0;

            var $oneOfFields;

            Object.defineProperty(SpotEarnAssetCreateOrder.prototype, "_textCode", {
                get: $util.oneOfGetter($oneOfFields = ["textCode"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(SpotEarnAssetCreateOrder.prototype, "_symbol", {
                get: $util.oneOfGetter($oneOfFields = ["symbol"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(SpotEarnAssetCreateOrder.prototype, "_side", {
                get: $util.oneOfGetter($oneOfFields = ["side"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            SpotEarnAssetCreateOrder.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.SpotEarnAssetCreateOrder();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.titleCode = reader.string();
                            break;
                        }
                    case 2: {
                            message.textCode = reader.string();
                            break;
                        }
                    case 3: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 4: {
                            message.side = reader.int32();
                            break;
                        }
                    case 5: {
                            message.type = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            SpotEarnAssetCreateOrder.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.SpotEarnAssetCreateOrder)
                    return object;
                var message = new $root.bydfi.contract.SpotEarnAssetCreateOrder();
                if (object.titleCode != null)
                    message.titleCode = String(object.titleCode);
                if (object.textCode != null)
                    message.textCode = String(object.textCode);
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.side != null)
                    message.side = object.side | 0;
                if (object.type != null)
                    message.type = object.type | 0;
                return message;
            };

            SpotEarnAssetCreateOrder.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.titleCode = "";
                    object.type = 0;
                }
                if (message.titleCode != null && message.hasOwnProperty("titleCode"))
                    object.titleCode = message.titleCode;
                if (message.textCode != null && message.hasOwnProperty("textCode")) {
                    object.textCode = message.textCode;
                    if (options.oneofs)
                        object._textCode = "textCode";
                }
                if (message.symbol != null && message.hasOwnProperty("symbol")) {
                    object.symbol = message.symbol;
                    if (options.oneofs)
                        object._symbol = "symbol";
                }
                if (message.side != null && message.hasOwnProperty("side")) {
                    object.side = message.side;
                    if (options.oneofs)
                        object._side = "side";
                }
                if (message.type != null && message.hasOwnProperty("type"))
                    object.type = message.type;
                return object;
            };

            SpotEarnAssetCreateOrder.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return SpotEarnAssetCreateOrder;
        })();

        contract.Tick = (function() {

            function Tick(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            Tick.prototype.symbol = "";
            Tick.prototype.lp = "";
            Tick.prototype.rfr = "";
            Tick.prototype.fp = "";
            Tick.prototype.ip = "";
            Tick.prototype.v24 = "";
            Tick.prototype.a24 = "";
            Tick.prototype.maxB = "";
            Tick.prototype.minA = "";
            Tick.prototype.lp24 = "";
            Tick.prototype.hp24 = "";
            Tick.prototype.ts = $util.Long ? $util.Long.fromBits(0,0,false) : 0;

            Tick.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.Tick();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.lp = reader.string();
                            break;
                        }
                    case 3: {
                            message.rfr = reader.string();
                            break;
                        }
                    case 4: {
                            message.fp = reader.string();
                            break;
                        }
                    case 5: {
                            message.ip = reader.string();
                            break;
                        }
                    case 6: {
                            message.v24 = reader.string();
                            break;
                        }
                    case 7: {
                            message.a24 = reader.string();
                            break;
                        }
                    case 8: {
                            message.maxB = reader.string();
                            break;
                        }
                    case 9: {
                            message.minA = reader.string();
                            break;
                        }
                    case 10: {
                            message.lp24 = reader.string();
                            break;
                        }
                    case 11: {
                            message.hp24 = reader.string();
                            break;
                        }
                    case 12: {
                            message.ts = reader.int64();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            Tick.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.Tick)
                    return object;
                var message = new $root.bydfi.contract.Tick();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.lp != null)
                    message.lp = String(object.lp);
                if (object.rfr != null)
                    message.rfr = String(object.rfr);
                if (object.fp != null)
                    message.fp = String(object.fp);
                if (object.ip != null)
                    message.ip = String(object.ip);
                if (object.v24 != null)
                    message.v24 = String(object.v24);
                if (object.a24 != null)
                    message.a24 = String(object.a24);
                if (object.maxB != null)
                    message.maxB = String(object.maxB);
                if (object.minA != null)
                    message.minA = String(object.minA);
                if (object.lp24 != null)
                    message.lp24 = String(object.lp24);
                if (object.hp24 != null)
                    message.hp24 = String(object.hp24);
                if (object.ts != null)
                    if ($util.Long)
                        (message.ts = $util.Long.fromValue(object.ts)).unsigned = false;
                    else if (typeof object.ts === "string")
                        message.ts = parseInt(object.ts, 10);
                    else if (typeof object.ts === "number")
                        message.ts = object.ts;
                    else if (typeof object.ts === "object")
                        message.ts = new $util.LongBits(object.ts.low >>> 0, object.ts.high >>> 0).toNumber();
                return message;
            };

            Tick.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.lp = "";
                    object.rfr = "";
                    object.fp = "";
                    object.ip = "";
                    object.v24 = "";
                    object.a24 = "";
                    object.maxB = "";
                    object.minA = "";
                    object.lp24 = "";
                    object.hp24 = "";
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.ts = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.ts = options.longs === String ? "0" : 0;
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.lp != null && message.hasOwnProperty("lp"))
                    object.lp = message.lp;
                if (message.rfr != null && message.hasOwnProperty("rfr"))
                    object.rfr = message.rfr;
                if (message.fp != null && message.hasOwnProperty("fp"))
                    object.fp = message.fp;
                if (message.ip != null && message.hasOwnProperty("ip"))
                    object.ip = message.ip;
                if (message.v24 != null && message.hasOwnProperty("v24"))
                    object.v24 = message.v24;
                if (message.a24 != null && message.hasOwnProperty("a24"))
                    object.a24 = message.a24;
                if (message.maxB != null && message.hasOwnProperty("maxB"))
                    object.maxB = message.maxB;
                if (message.minA != null && message.hasOwnProperty("minA"))
                    object.minA = message.minA;
                if (message.lp24 != null && message.hasOwnProperty("lp24"))
                    object.lp24 = message.lp24;
                if (message.hp24 != null && message.hasOwnProperty("hp24"))
                    object.hp24 = message.hp24;
                if (message.ts != null && message.hasOwnProperty("ts"))
                    if (typeof message.ts === "number")
                        object.ts = options.longs === String ? String(message.ts) : message.ts;
                    else
                        object.ts = options.longs === String ? $util.Long.prototype.toString.call(message.ts) : options.longs === Number ? new $util.LongBits(message.ts.low >>> 0, message.ts.high >>> 0).toNumber() : message.ts;
                return object;
            };

            Tick.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return Tick;
        })();

        contract.TickIncrement = (function() {

            function TickIncrement(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            TickIncrement.prototype.symbol = "";
            TickIncrement.prototype.lp = null;
            TickIncrement.prototype.rfr = null;
            TickIncrement.prototype.fp = null;
            TickIncrement.prototype.ip = null;
            TickIncrement.prototype.v24 = null;
            TickIncrement.prototype.a24 = null;
            TickIncrement.prototype.maxB = null;
            TickIncrement.prototype.minA = null;
            TickIncrement.prototype.lp24 = null;
            TickIncrement.prototype.hp24 = null;
            TickIncrement.prototype.ts = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            TickIncrement.prototype.cid = 0;

            var $oneOfFields;

            Object.defineProperty(TickIncrement.prototype, "_lp", {
                get: $util.oneOfGetter($oneOfFields = ["lp"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(TickIncrement.prototype, "_rfr", {
                get: $util.oneOfGetter($oneOfFields = ["rfr"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(TickIncrement.prototype, "_fp", {
                get: $util.oneOfGetter($oneOfFields = ["fp"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(TickIncrement.prototype, "_ip", {
                get: $util.oneOfGetter($oneOfFields = ["ip"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(TickIncrement.prototype, "_v24", {
                get: $util.oneOfGetter($oneOfFields = ["v24"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(TickIncrement.prototype, "_a24", {
                get: $util.oneOfGetter($oneOfFields = ["a24"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(TickIncrement.prototype, "_maxB", {
                get: $util.oneOfGetter($oneOfFields = ["maxB"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(TickIncrement.prototype, "_minA", {
                get: $util.oneOfGetter($oneOfFields = ["minA"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(TickIncrement.prototype, "_lp24", {
                get: $util.oneOfGetter($oneOfFields = ["lp24"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(TickIncrement.prototype, "_hp24", {
                get: $util.oneOfGetter($oneOfFields = ["hp24"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            TickIncrement.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.TickIncrement();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.lp = reader.string();
                            break;
                        }
                    case 3: {
                            message.rfr = reader.string();
                            break;
                        }
                    case 4: {
                            message.fp = reader.string();
                            break;
                        }
                    case 5: {
                            message.ip = reader.string();
                            break;
                        }
                    case 6: {
                            message.v24 = reader.string();
                            break;
                        }
                    case 7: {
                            message.a24 = reader.string();
                            break;
                        }
                    case 8: {
                            message.maxB = reader.string();
                            break;
                        }
                    case 9: {
                            message.minA = reader.string();
                            break;
                        }
                    case 10: {
                            message.lp24 = reader.string();
                            break;
                        }
                    case 11: {
                            message.hp24 = reader.string();
                            break;
                        }
                    case 12: {
                            message.ts = reader.int64();
                            break;
                        }
                    case 13: {
                            message.cid = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            TickIncrement.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.TickIncrement)
                    return object;
                var message = new $root.bydfi.contract.TickIncrement();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.lp != null)
                    message.lp = String(object.lp);
                if (object.rfr != null)
                    message.rfr = String(object.rfr);
                if (object.fp != null)
                    message.fp = String(object.fp);
                if (object.ip != null)
                    message.ip = String(object.ip);
                if (object.v24 != null)
                    message.v24 = String(object.v24);
                if (object.a24 != null)
                    message.a24 = String(object.a24);
                if (object.maxB != null)
                    message.maxB = String(object.maxB);
                if (object.minA != null)
                    message.minA = String(object.minA);
                if (object.lp24 != null)
                    message.lp24 = String(object.lp24);
                if (object.hp24 != null)
                    message.hp24 = String(object.hp24);
                if (object.ts != null)
                    if ($util.Long)
                        (message.ts = $util.Long.fromValue(object.ts)).unsigned = false;
                    else if (typeof object.ts === "string")
                        message.ts = parseInt(object.ts, 10);
                    else if (typeof object.ts === "number")
                        message.ts = object.ts;
                    else if (typeof object.ts === "object")
                        message.ts = new $util.LongBits(object.ts.low >>> 0, object.ts.high >>> 0).toNumber();
                if (object.cid != null)
                    message.cid = object.cid | 0;
                return message;
            };

            TickIncrement.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.ts = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.ts = options.longs === String ? "0" : 0;
                    object.cid = 0;
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.lp != null && message.hasOwnProperty("lp")) {
                    object.lp = message.lp;
                    if (options.oneofs)
                        object._lp = "lp";
                }
                if (message.rfr != null && message.hasOwnProperty("rfr")) {
                    object.rfr = message.rfr;
                    if (options.oneofs)
                        object._rfr = "rfr";
                }
                if (message.fp != null && message.hasOwnProperty("fp")) {
                    object.fp = message.fp;
                    if (options.oneofs)
                        object._fp = "fp";
                }
                if (message.ip != null && message.hasOwnProperty("ip")) {
                    object.ip = message.ip;
                    if (options.oneofs)
                        object._ip = "ip";
                }
                if (message.v24 != null && message.hasOwnProperty("v24")) {
                    object.v24 = message.v24;
                    if (options.oneofs)
                        object._v24 = "v24";
                }
                if (message.a24 != null && message.hasOwnProperty("a24")) {
                    object.a24 = message.a24;
                    if (options.oneofs)
                        object._a24 = "a24";
                }
                if (message.maxB != null && message.hasOwnProperty("maxB")) {
                    object.maxB = message.maxB;
                    if (options.oneofs)
                        object._maxB = "maxB";
                }
                if (message.minA != null && message.hasOwnProperty("minA")) {
                    object.minA = message.minA;
                    if (options.oneofs)
                        object._minA = "minA";
                }
                if (message.lp24 != null && message.hasOwnProperty("lp24")) {
                    object.lp24 = message.lp24;
                    if (options.oneofs)
                        object._lp24 = "lp24";
                }
                if (message.hp24 != null && message.hasOwnProperty("hp24")) {
                    object.hp24 = message.hp24;
                    if (options.oneofs)
                        object._hp24 = "hp24";
                }
                if (message.ts != null && message.hasOwnProperty("ts"))
                    if (typeof message.ts === "number")
                        object.ts = options.longs === String ? String(message.ts) : message.ts;
                    else
                        object.ts = options.longs === String ? $util.Long.prototype.toString.call(message.ts) : options.longs === Number ? new $util.LongBits(message.ts.low >>> 0, message.ts.high >>> 0).toNumber() : message.ts;
                if (message.cid != null && message.hasOwnProperty("cid"))
                    object.cid = message.cid;
                return object;
            };

            TickIncrement.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return TickIncrement;
        })();

        contract.TickIncrementList = (function() {

            function TickIncrementList(properties) {
                this.tickIncrement = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            TickIncrementList.prototype.tickIncrement = $util.emptyArray;

            TickIncrementList.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.TickIncrementList();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            if (!(message.tickIncrement && message.tickIncrement.length))
                                message.tickIncrement = [];
                            message.tickIncrement.push($root.bydfi.contract.TickIncrement.decode(reader, reader.uint32()));
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            TickIncrementList.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.TickIncrementList)
                    return object;
                var message = new $root.bydfi.contract.TickIncrementList();
                if (object.tickIncrement) {
                    if (!Array.isArray(object.tickIncrement))
                        throw TypeError(".bydfi.contract.TickIncrementList.tickIncrement: array expected");
                    message.tickIncrement = [];
                    for (var i = 0; i < object.tickIncrement.length; ++i) {
                        if (typeof object.tickIncrement[i] !== "object")
                            throw TypeError(".bydfi.contract.TickIncrementList.tickIncrement: object expected");
                        message.tickIncrement[i] = $root.bydfi.contract.TickIncrement.fromObject(object.tickIncrement[i]);
                    }
                }
                return message;
            };

            TickIncrementList.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults)
                    object.tickIncrement = [];
                if (message.tickIncrement && message.tickIncrement.length) {
                    object.tickIncrement = [];
                    for (var j = 0; j < message.tickIncrement.length; ++j)
                        object.tickIncrement[j] = $root.bydfi.contract.TickIncrement.toObject(message.tickIncrement[j], options);
                }
                return object;
            };

            TickIncrementList.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return TickIncrementList;
        })();

        contract.TickList = (function() {

            function TickList(properties) {
                this.tick = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            TickList.prototype.tick = $util.emptyArray;

            TickList.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.TickList();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            if (!(message.tick && message.tick.length))
                                message.tick = [];
                            message.tick.push($root.bydfi.contract.Tick.decode(reader, reader.uint32()));
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            TickList.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.TickList)
                    return object;
                var message = new $root.bydfi.contract.TickList();
                if (object.tick) {
                    if (!Array.isArray(object.tick))
                        throw TypeError(".bydfi.contract.TickList.tick: array expected");
                    message.tick = [];
                    for (var i = 0; i < object.tick.length; ++i) {
                        if (typeof object.tick[i] !== "object")
                            throw TypeError(".bydfi.contract.TickList.tick: object expected");
                        message.tick[i] = $root.bydfi.contract.Tick.fromObject(object.tick[i]);
                    }
                }
                return message;
            };

            TickList.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults)
                    object.tick = [];
                if (message.tick && message.tick.length) {
                    object.tick = [];
                    for (var j = 0; j < message.tick.length; ++j)
                        object.tick[j] = $root.bydfi.contract.Tick.toObject(message.tick[j], options);
                }
                return object;
            };

            TickList.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return TickList;
        })();

        contract.Ticker = (function() {

            function Ticker(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            Ticker.prototype.symbol = "";
            Ticker.prototype.lastPrice = "";
            Ticker.prototype.riseFallRate = "";
            Ticker.prototype.fairPrice = "";
            Ticker.prototype.indexPrice = "";
            Ticker.prototype.volume24 = "";
            Ticker.prototype.amount24 = "";
            Ticker.prototype.maxBidPrice = "";
            Ticker.prototype.minAskPrice = "";
            Ticker.prototype.lower24Price = "";
            Ticker.prototype.high24Price = "";
            Ticker.prototype.timestamp = $util.Long ? $util.Long.fromBits(0,0,false) : 0;

            Ticker.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.Ticker();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.lastPrice = reader.string();
                            break;
                        }
                    case 3: {
                            message.riseFallRate = reader.string();
                            break;
                        }
                    case 4: {
                            message.fairPrice = reader.string();
                            break;
                        }
                    case 5: {
                            message.indexPrice = reader.string();
                            break;
                        }
                    case 6: {
                            message.volume24 = reader.string();
                            break;
                        }
                    case 7: {
                            message.amount24 = reader.string();
                            break;
                        }
                    case 8: {
                            message.maxBidPrice = reader.string();
                            break;
                        }
                    case 9: {
                            message.minAskPrice = reader.string();
                            break;
                        }
                    case 10: {
                            message.lower24Price = reader.string();
                            break;
                        }
                    case 11: {
                            message.high24Price = reader.string();
                            break;
                        }
                    case 12: {
                            message.timestamp = reader.int64();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            Ticker.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.Ticker)
                    return object;
                var message = new $root.bydfi.contract.Ticker();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.lastPrice != null)
                    message.lastPrice = String(object.lastPrice);
                if (object.riseFallRate != null)
                    message.riseFallRate = String(object.riseFallRate);
                if (object.fairPrice != null)
                    message.fairPrice = String(object.fairPrice);
                if (object.indexPrice != null)
                    message.indexPrice = String(object.indexPrice);
                if (object.volume24 != null)
                    message.volume24 = String(object.volume24);
                if (object.amount24 != null)
                    message.amount24 = String(object.amount24);
                if (object.maxBidPrice != null)
                    message.maxBidPrice = String(object.maxBidPrice);
                if (object.minAskPrice != null)
                    message.minAskPrice = String(object.minAskPrice);
                if (object.lower24Price != null)
                    message.lower24Price = String(object.lower24Price);
                if (object.high24Price != null)
                    message.high24Price = String(object.high24Price);
                if (object.timestamp != null)
                    if ($util.Long)
                        (message.timestamp = $util.Long.fromValue(object.timestamp)).unsigned = false;
                    else if (typeof object.timestamp === "string")
                        message.timestamp = parseInt(object.timestamp, 10);
                    else if (typeof object.timestamp === "number")
                        message.timestamp = object.timestamp;
                    else if (typeof object.timestamp === "object")
                        message.timestamp = new $util.LongBits(object.timestamp.low >>> 0, object.timestamp.high >>> 0).toNumber();
                return message;
            };

            Ticker.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.lastPrice = "";
                    object.riseFallRate = "";
                    object.fairPrice = "";
                    object.indexPrice = "";
                    object.volume24 = "";
                    object.amount24 = "";
                    object.maxBidPrice = "";
                    object.minAskPrice = "";
                    object.lower24Price = "";
                    object.high24Price = "";
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.timestamp = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.timestamp = options.longs === String ? "0" : 0;
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.lastPrice != null && message.hasOwnProperty("lastPrice"))
                    object.lastPrice = message.lastPrice;
                if (message.riseFallRate != null && message.hasOwnProperty("riseFallRate"))
                    object.riseFallRate = message.riseFallRate;
                if (message.fairPrice != null && message.hasOwnProperty("fairPrice"))
                    object.fairPrice = message.fairPrice;
                if (message.indexPrice != null && message.hasOwnProperty("indexPrice"))
                    object.indexPrice = message.indexPrice;
                if (message.volume24 != null && message.hasOwnProperty("volume24"))
                    object.volume24 = message.volume24;
                if (message.amount24 != null && message.hasOwnProperty("amount24"))
                    object.amount24 = message.amount24;
                if (message.maxBidPrice != null && message.hasOwnProperty("maxBidPrice"))
                    object.maxBidPrice = message.maxBidPrice;
                if (message.minAskPrice != null && message.hasOwnProperty("minAskPrice"))
                    object.minAskPrice = message.minAskPrice;
                if (message.lower24Price != null && message.hasOwnProperty("lower24Price"))
                    object.lower24Price = message.lower24Price;
                if (message.high24Price != null && message.hasOwnProperty("high24Price"))
                    object.high24Price = message.high24Price;
                if (message.timestamp != null && message.hasOwnProperty("timestamp"))
                    if (typeof message.timestamp === "number")
                        object.timestamp = options.longs === String ? String(message.timestamp) : message.timestamp;
                    else
                        object.timestamp = options.longs === String ? $util.Long.prototype.toString.call(message.timestamp) : options.longs === Number ? new $util.LongBits(message.timestamp.low >>> 0, message.timestamp.high >>> 0).toNumber() : message.timestamp;
                return object;
            };

            Ticker.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return Ticker;
        })();

        contract.TickerDetail = (function() {

            function TickerDetail(properties) {
                this.riseFallRates = [];
                this.riseFallRatesOfTimezone = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            TickerDetail.prototype.symbol = "";
            TickerDetail.prototype.lastPrice = "";
            TickerDetail.prototype.riseFallRate = "";
            TickerDetail.prototype.fairPrice = "";
            TickerDetail.prototype.indexPrice = "";
            TickerDetail.prototype.volume24 = "";
            TickerDetail.prototype.amount24 = "";
            TickerDetail.prototype.maxBidPrice = "";
            TickerDetail.prototype.minAskPrice = "";
            TickerDetail.prototype.lower24Price = "";
            TickerDetail.prototype.high24Price = "";
            TickerDetail.prototype.timestamp = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            TickerDetail.prototype.bid1 = "";
            TickerDetail.prototype.ask1 = "";
            TickerDetail.prototype.holdVol = "";
            TickerDetail.prototype.riseFallValue = "";
            TickerDetail.prototype.fundingRate = "";
            TickerDetail.prototype.zone = "";
            TickerDetail.prototype.riseFallRates = $util.emptyArray;
            TickerDetail.prototype.riseFallRatesOfTimezone = $util.emptyArray;

            TickerDetail.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.TickerDetail();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.lastPrice = reader.string();
                            break;
                        }
                    case 3: {
                            message.riseFallRate = reader.string();
                            break;
                        }
                    case 4: {
                            message.fairPrice = reader.string();
                            break;
                        }
                    case 5: {
                            message.indexPrice = reader.string();
                            break;
                        }
                    case 6: {
                            message.volume24 = reader.string();
                            break;
                        }
                    case 7: {
                            message.amount24 = reader.string();
                            break;
                        }
                    case 8: {
                            message.maxBidPrice = reader.string();
                            break;
                        }
                    case 9: {
                            message.minAskPrice = reader.string();
                            break;
                        }
                    case 10: {
                            message.lower24Price = reader.string();
                            break;
                        }
                    case 11: {
                            message.high24Price = reader.string();
                            break;
                        }
                    case 12: {
                            message.timestamp = reader.int64();
                            break;
                        }
                    case 13: {
                            message.bid1 = reader.string();
                            break;
                        }
                    case 14: {
                            message.ask1 = reader.string();
                            break;
                        }
                    case 15: {
                            message.holdVol = reader.string();
                            break;
                        }
                    case 16: {
                            message.riseFallValue = reader.string();
                            break;
                        }
                    case 17: {
                            message.fundingRate = reader.string();
                            break;
                        }
                    case 18: {
                            message.zone = reader.string();
                            break;
                        }
                    case 19: {
                            if (!(message.riseFallRates && message.riseFallRates.length))
                                message.riseFallRates = [];
                            message.riseFallRates.push(reader.string());
                            break;
                        }
                    case 20: {
                            if (!(message.riseFallRatesOfTimezone && message.riseFallRatesOfTimezone.length))
                                message.riseFallRatesOfTimezone = [];
                            message.riseFallRatesOfTimezone.push(reader.string());
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            TickerDetail.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.TickerDetail)
                    return object;
                var message = new $root.bydfi.contract.TickerDetail();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                if (object.lastPrice != null)
                    message.lastPrice = String(object.lastPrice);
                if (object.riseFallRate != null)
                    message.riseFallRate = String(object.riseFallRate);
                if (object.fairPrice != null)
                    message.fairPrice = String(object.fairPrice);
                if (object.indexPrice != null)
                    message.indexPrice = String(object.indexPrice);
                if (object.volume24 != null)
                    message.volume24 = String(object.volume24);
                if (object.amount24 != null)
                    message.amount24 = String(object.amount24);
                if (object.maxBidPrice != null)
                    message.maxBidPrice = String(object.maxBidPrice);
                if (object.minAskPrice != null)
                    message.minAskPrice = String(object.minAskPrice);
                if (object.lower24Price != null)
                    message.lower24Price = String(object.lower24Price);
                if (object.high24Price != null)
                    message.high24Price = String(object.high24Price);
                if (object.timestamp != null)
                    if ($util.Long)
                        (message.timestamp = $util.Long.fromValue(object.timestamp)).unsigned = false;
                    else if (typeof object.timestamp === "string")
                        message.timestamp = parseInt(object.timestamp, 10);
                    else if (typeof object.timestamp === "number")
                        message.timestamp = object.timestamp;
                    else if (typeof object.timestamp === "object")
                        message.timestamp = new $util.LongBits(object.timestamp.low >>> 0, object.timestamp.high >>> 0).toNumber();
                if (object.bid1 != null)
                    message.bid1 = String(object.bid1);
                if (object.ask1 != null)
                    message.ask1 = String(object.ask1);
                if (object.holdVol != null)
                    message.holdVol = String(object.holdVol);
                if (object.riseFallValue != null)
                    message.riseFallValue = String(object.riseFallValue);
                if (object.fundingRate != null)
                    message.fundingRate = String(object.fundingRate);
                if (object.zone != null)
                    message.zone = String(object.zone);
                if (object.riseFallRates) {
                    if (!Array.isArray(object.riseFallRates))
                        throw TypeError(".bydfi.contract.TickerDetail.riseFallRates: array expected");
                    message.riseFallRates = [];
                    for (var i = 0; i < object.riseFallRates.length; ++i)
                        message.riseFallRates[i] = String(object.riseFallRates[i]);
                }
                if (object.riseFallRatesOfTimezone) {
                    if (!Array.isArray(object.riseFallRatesOfTimezone))
                        throw TypeError(".bydfi.contract.TickerDetail.riseFallRatesOfTimezone: array expected");
                    message.riseFallRatesOfTimezone = [];
                    for (var i = 0; i < object.riseFallRatesOfTimezone.length; ++i)
                        message.riseFallRatesOfTimezone[i] = String(object.riseFallRatesOfTimezone[i]);
                }
                return message;
            };

            TickerDetail.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults) {
                    object.riseFallRates = [];
                    object.riseFallRatesOfTimezone = [];
                }
                if (options.defaults) {
                    object.symbol = "";
                    object.lastPrice = "";
                    object.riseFallRate = "";
                    object.fairPrice = "";
                    object.indexPrice = "";
                    object.volume24 = "";
                    object.amount24 = "";
                    object.maxBidPrice = "";
                    object.minAskPrice = "";
                    object.lower24Price = "";
                    object.high24Price = "";
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.timestamp = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.timestamp = options.longs === String ? "0" : 0;
                    object.bid1 = "";
                    object.ask1 = "";
                    object.holdVol = "";
                    object.riseFallValue = "";
                    object.fundingRate = "";
                    object.zone = "";
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.lastPrice != null && message.hasOwnProperty("lastPrice"))
                    object.lastPrice = message.lastPrice;
                if (message.riseFallRate != null && message.hasOwnProperty("riseFallRate"))
                    object.riseFallRate = message.riseFallRate;
                if (message.fairPrice != null && message.hasOwnProperty("fairPrice"))
                    object.fairPrice = message.fairPrice;
                if (message.indexPrice != null && message.hasOwnProperty("indexPrice"))
                    object.indexPrice = message.indexPrice;
                if (message.volume24 != null && message.hasOwnProperty("volume24"))
                    object.volume24 = message.volume24;
                if (message.amount24 != null && message.hasOwnProperty("amount24"))
                    object.amount24 = message.amount24;
                if (message.maxBidPrice != null && message.hasOwnProperty("maxBidPrice"))
                    object.maxBidPrice = message.maxBidPrice;
                if (message.minAskPrice != null && message.hasOwnProperty("minAskPrice"))
                    object.minAskPrice = message.minAskPrice;
                if (message.lower24Price != null && message.hasOwnProperty("lower24Price"))
                    object.lower24Price = message.lower24Price;
                if (message.high24Price != null && message.hasOwnProperty("high24Price"))
                    object.high24Price = message.high24Price;
                if (message.timestamp != null && message.hasOwnProperty("timestamp"))
                    if (typeof message.timestamp === "number")
                        object.timestamp = options.longs === String ? String(message.timestamp) : message.timestamp;
                    else
                        object.timestamp = options.longs === String ? $util.Long.prototype.toString.call(message.timestamp) : options.longs === Number ? new $util.LongBits(message.timestamp.low >>> 0, message.timestamp.high >>> 0).toNumber() : message.timestamp;
                if (message.bid1 != null && message.hasOwnProperty("bid1"))
                    object.bid1 = message.bid1;
                if (message.ask1 != null && message.hasOwnProperty("ask1"))
                    object.ask1 = message.ask1;
                if (message.holdVol != null && message.hasOwnProperty("holdVol"))
                    object.holdVol = message.holdVol;
                if (message.riseFallValue != null && message.hasOwnProperty("riseFallValue"))
                    object.riseFallValue = message.riseFallValue;
                if (message.fundingRate != null && message.hasOwnProperty("fundingRate"))
                    object.fundingRate = message.fundingRate;
                if (message.zone != null && message.hasOwnProperty("zone"))
                    object.zone = message.zone;
                if (message.riseFallRates && message.riseFallRates.length) {
                    object.riseFallRates = [];
                    for (var j = 0; j < message.riseFallRates.length; ++j)
                        object.riseFallRates[j] = message.riseFallRates[j];
                }
                if (message.riseFallRatesOfTimezone && message.riseFallRatesOfTimezone.length) {
                    object.riseFallRatesOfTimezone = [];
                    for (var j = 0; j < message.riseFallRatesOfTimezone.length; ++j)
                        object.riseFallRatesOfTimezone[j] = message.riseFallRatesOfTimezone[j];
                }
                return object;
            };

            TickerDetail.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return TickerDetail;
        })();

        contract.TickerList = (function() {

            function TickerList(properties) {
                this.ticker = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            TickerList.prototype.ticker = $util.emptyArray;

            TickerList.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.TickerList();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            if (!(message.ticker && message.ticker.length))
                                message.ticker = [];
                            message.ticker.push($root.bydfi.contract.Ticker.decode(reader, reader.uint32()));
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            TickerList.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.TickerList)
                    return object;
                var message = new $root.bydfi.contract.TickerList();
                if (object.ticker) {
                    if (!Array.isArray(object.ticker))
                        throw TypeError(".bydfi.contract.TickerList.ticker: array expected");
                    message.ticker = [];
                    for (var i = 0; i < object.ticker.length; ++i) {
                        if (typeof object.ticker[i] !== "object")
                            throw TypeError(".bydfi.contract.TickerList.ticker: object expected");
                        message.ticker[i] = $root.bydfi.contract.Ticker.fromObject(object.ticker[i]);
                    }
                }
                return message;
            };

            TickerList.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults)
                    object.ticker = [];
                if (message.ticker && message.ticker.length) {
                    object.ticker = [];
                    for (var j = 0; j < message.ticker.length; ++j)
                        object.ticker[j] = $root.bydfi.contract.Ticker.toObject(message.ticker[j], options);
                }
                return object;
            };

            TickerList.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return TickerList;
        })();

        contract.UcenterFaceAuthNotify = (function() {

            function UcenterFaceAuthNotify(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            UcenterFaceAuthNotify.prototype.status = 0;

            UcenterFaceAuthNotify.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.UcenterFaceAuthNotify();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.status = reader.int32();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            UcenterFaceAuthNotify.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.UcenterFaceAuthNotify)
                    return object;
                var message = new $root.bydfi.contract.UcenterFaceAuthNotify();
                if (object.status != null)
                    message.status = object.status | 0;
                return message;
            };

            UcenterFaceAuthNotify.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults)
                    object.status = 0;
                if (message.status != null && message.hasOwnProperty("status"))
                    object.status = message.status;
                return object;
            };

            UcenterFaceAuthNotify.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return UcenterFaceAuthNotify;
        })();

        contract.UsStocksContractTradeTimeChange = (function() {

            function UsStocksContractTradeTimeChange(properties) {
                this.contractIds = [];
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            UsStocksContractTradeTimeChange.prototype.contractIds = $util.emptyArray;

            UsStocksContractTradeTimeChange.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.UsStocksContractTradeTimeChange();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            if (!(message.contractIds && message.contractIds.length))
                                message.contractIds = [];
                            if ((tag & 7) === 2) {
                                var end2 = reader.uint32() + reader.pos;
                                while (reader.pos < end2)
                                    message.contractIds.push(reader.int32());
                            } else
                                message.contractIds.push(reader.int32());
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            UsStocksContractTradeTimeChange.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.UsStocksContractTradeTimeChange)
                    return object;
                var message = new $root.bydfi.contract.UsStocksContractTradeTimeChange();
                if (object.contractIds) {
                    if (!Array.isArray(object.contractIds))
                        throw TypeError(".bydfi.contract.UsStocksContractTradeTimeChange.contractIds: array expected");
                    message.contractIds = [];
                    for (var i = 0; i < object.contractIds.length; ++i)
                        message.contractIds[i] = object.contractIds[i] | 0;
                }
                return message;
            };

            UsStocksContractTradeTimeChange.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.arrays || options.defaults)
                    object.contractIds = [];
                if (message.contractIds && message.contractIds.length) {
                    object.contractIds = [];
                    for (var j = 0; j < message.contractIds.length; ++j)
                        object.contractIds[j] = message.contractIds[j];
                }
                return object;
            };

            UsStocksContractTradeTimeChange.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return UsStocksContractTradeTimeChange;
        })();

        contract.UserPreference = (function() {

            function UserPreference(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            UserPreference.prototype.key = "";
            UserPreference.prototype.value = "";

            UserPreference.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.UserPreference();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.key = reader.string();
                            break;
                        }
                    case 2: {
                            message.value = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            UserPreference.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.UserPreference)
                    return object;
                var message = new $root.bydfi.contract.UserPreference();
                if (object.key != null)
                    message.key = String(object.key);
                if (object.value != null)
                    message.value = String(object.value);
                return message;
            };

            UserPreference.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.key = "";
                    object.value = "";
                }
                if (message.key != null && message.hasOwnProperty("key"))
                    object.key = message.key;
                if (message.value != null && message.hasOwnProperty("value"))
                    object.value = message.value;
                return object;
            };

            UserPreference.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return UserPreference;
        })();

        contract.UserTradeDeposit = (function() {

            function UserTradeDeposit(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            UserTradeDeposit.prototype.tp = "";
            UserTradeDeposit.prototype.rid = null;
            UserTradeDeposit.prototype.tamt = "";
            UserTradeDeposit.prototype.damt = "";
            UserTradeDeposit.prototype.st = "";
            UserTradeDeposit.prototype.ts = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            UserTradeDeposit.prototype.pc = 0;
            UserTradeDeposit.prototype.cuf = 0;
            UserTradeDeposit.prototype.cfcf = "";
            UserTradeDeposit.prototype.cfda = "";

            var $oneOfFields;

            Object.defineProperty(UserTradeDeposit.prototype, "_rid", {
                get: $util.oneOfGetter($oneOfFields = ["rid"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            UserTradeDeposit.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.UserTradeDeposit();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.tp = reader.string();
                            break;
                        }
                    case 2: {
                            message.rid = reader.int64();
                            break;
                        }
                    case 3: {
                            message.tamt = reader.string();
                            break;
                        }
                    case 4: {
                            message.damt = reader.string();
                            break;
                        }
                    case 5: {
                            message.st = reader.string();
                            break;
                        }
                    case 6: {
                            message.ts = reader.int64();
                            break;
                        }
                    case 7: {
                            message.pc = reader.int32();
                            break;
                        }
                    case 8: {
                            message.cuf = reader.int32();
                            break;
                        }
                    case 9: {
                            message.cfcf = reader.string();
                            break;
                        }
                    case 10: {
                            message.cfda = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            UserTradeDeposit.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.UserTradeDeposit)
                    return object;
                var message = new $root.bydfi.contract.UserTradeDeposit();
                if (object.tp != null)
                    message.tp = String(object.tp);
                if (object.rid != null)
                    if ($util.Long)
                        (message.rid = $util.Long.fromValue(object.rid)).unsigned = false;
                    else if (typeof object.rid === "string")
                        message.rid = parseInt(object.rid, 10);
                    else if (typeof object.rid === "number")
                        message.rid = object.rid;
                    else if (typeof object.rid === "object")
                        message.rid = new $util.LongBits(object.rid.low >>> 0, object.rid.high >>> 0).toNumber();
                if (object.tamt != null)
                    message.tamt = String(object.tamt);
                if (object.damt != null)
                    message.damt = String(object.damt);
                if (object.st != null)
                    message.st = String(object.st);
                if (object.ts != null)
                    if ($util.Long)
                        (message.ts = $util.Long.fromValue(object.ts)).unsigned = false;
                    else if (typeof object.ts === "string")
                        message.ts = parseInt(object.ts, 10);
                    else if (typeof object.ts === "number")
                        message.ts = object.ts;
                    else if (typeof object.ts === "object")
                        message.ts = new $util.LongBits(object.ts.low >>> 0, object.ts.high >>> 0).toNumber();
                if (object.pc != null)
                    message.pc = object.pc | 0;
                if (object.cuf != null)
                    message.cuf = object.cuf | 0;
                if (object.cfcf != null)
                    message.cfcf = String(object.cfcf);
                if (object.cfda != null)
                    message.cfda = String(object.cfda);
                return message;
            };

            UserTradeDeposit.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.tp = "";
                    object.tamt = "";
                    object.damt = "";
                    object.st = "";
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.ts = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.ts = options.longs === String ? "0" : 0;
                    object.pc = 0;
                    object.cuf = 0;
                    object.cfcf = "";
                    object.cfda = "";
                }
                if (message.tp != null && message.hasOwnProperty("tp"))
                    object.tp = message.tp;
                if (message.rid != null && message.hasOwnProperty("rid")) {
                    if (typeof message.rid === "number")
                        object.rid = options.longs === String ? String(message.rid) : message.rid;
                    else
                        object.rid = options.longs === String ? $util.Long.prototype.toString.call(message.rid) : options.longs === Number ? new $util.LongBits(message.rid.low >>> 0, message.rid.high >>> 0).toNumber() : message.rid;
                    if (options.oneofs)
                        object._rid = "rid";
                }
                if (message.tamt != null && message.hasOwnProperty("tamt"))
                    object.tamt = message.tamt;
                if (message.damt != null && message.hasOwnProperty("damt"))
                    object.damt = message.damt;
                if (message.st != null && message.hasOwnProperty("st"))
                    object.st = message.st;
                if (message.ts != null && message.hasOwnProperty("ts"))
                    if (typeof message.ts === "number")
                        object.ts = options.longs === String ? String(message.ts) : message.ts;
                    else
                        object.ts = options.longs === String ? $util.Long.prototype.toString.call(message.ts) : options.longs === Number ? new $util.LongBits(message.ts.low >>> 0, message.ts.high >>> 0).toNumber() : message.ts;
                if (message.pc != null && message.hasOwnProperty("pc"))
                    object.pc = message.pc;
                if (message.cuf != null && message.hasOwnProperty("cuf"))
                    object.cuf = message.cuf;
                if (message.cfcf != null && message.hasOwnProperty("cfcf"))
                    object.cfcf = message.cfcf;
                if (message.cfda != null && message.hasOwnProperty("cfda"))
                    object.cfda = message.cfda;
                return object;
            };

            UserTradeDeposit.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return UserTradeDeposit;
        })();

        contract.WsKLine = (function() {

            function WsKLine(properties) {
                if (properties)
                    for (var keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null)
                            this[keys[i]] = properties[keys[i]];
            }

            WsKLine.prototype.symbol = "";
            WsKLine.prototype.interval = 0;
            WsKLine.prototype.t = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
            WsKLine.prototype.o = "";
            WsKLine.prototype.c = "";
            WsKLine.prototype.h = "";
            WsKLine.prototype.l = "";
            WsKLine.prototype.a = "";
            WsKLine.prototype.q = "";
            WsKLine.prototype.ro = null;
            WsKLine.prototype.rc = null;
            WsKLine.prototype.rh = null;
            WsKLine.prototype.rl = null;

            var $oneOfFields;

            Object.defineProperty(WsKLine.prototype, "_ro", {
                get: $util.oneOfGetter($oneOfFields = ["ro"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(WsKLine.prototype, "_rc", {
                get: $util.oneOfGetter($oneOfFields = ["rc"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(WsKLine.prototype, "_rh", {
                get: $util.oneOfGetter($oneOfFields = ["rh"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            Object.defineProperty(WsKLine.prototype, "_rl", {
                get: $util.oneOfGetter($oneOfFields = ["rl"]),
                set: $util.oneOfSetter($oneOfFields)
            });

            WsKLine.decode = function decode(reader, length, error) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                var end = length === undefined ? reader.len : reader.pos + length, message = new $root.bydfi.contract.WsKLine();
                while (reader.pos < end) {
                    var tag = reader.uint32();
                    if (tag === error)
                        break;
                    switch (tag >>> 3) {
                    case 1: {
                            message.symbol = reader.string();
                            break;
                        }
                    case 2: {
                            message.interval = reader.int32();
                            break;
                        }
                    case 3: {
                            message.t = reader.int64();
                            break;
                        }
                    case 4: {
                            message.o = reader.string();
                            break;
                        }
                    case 5: {
                            message.c = reader.string();
                            break;
                        }
                    case 6: {
                            message.h = reader.string();
                            break;
                        }
                    case 7: {
                            message.l = reader.string();
                            break;
                        }
                    case 8: {
                            message.a = reader.string();
                            break;
                        }
                    case 9: {
                            message.q = reader.string();
                            break;
                        }
                    case 10: {
                            message.ro = reader.string();
                            break;
                        }
                    case 11: {
                            message.rc = reader.string();
                            break;
                        }
                    case 12: {
                            message.rh = reader.string();
                            break;
                        }
                    case 13: {
                            message.rl = reader.string();
                            break;
                        }
                    default:
                        reader.skipType(tag & 7);
                        break;
                    }
                }
                return message;
            };

            WsKLine.fromObject = function fromObject(object) {
                if (object instanceof $root.bydfi.contract.WsKLine)
                    return object;
                var message = new $root.bydfi.contract.WsKLine();
                if (object.symbol != null)
                    message.symbol = String(object.symbol);
                switch (object.interval) {
                default:
                    if (typeof object.interval === "number") {
                        message.interval = object.interval;
                        break;
                    }
                    break;
                case "UNKNOWN":
                case 0:
                    message.interval = 0;
                    break;
                case "Second1":
                case 1:
                    message.interval = 1;
                    break;
                case "Min1":
                case 2:
                    message.interval = 2;
                    break;
                case "Min5":
                case 3:
                    message.interval = 3;
                    break;
                case "Min15":
                case 4:
                    message.interval = 4;
                    break;
                case "Min30":
                case 5:
                    message.interval = 5;
                    break;
                case "Min60":
                case 6:
                    message.interval = 6;
                    break;
                case "Hour4":
                case 7:
                    message.interval = 7;
                    break;
                case "Hour8":
                case 8:
                    message.interval = 8;
                    break;
                case "Day1":
                case 9:
                    message.interval = 9;
                    break;
                case "Week1":
                case 10:
                    message.interval = 10;
                    break;
                case "Month1":
                case 11:
                    message.interval = 11;
                    break;
                }
                if (object.t != null)
                    if ($util.Long)
                        (message.t = $util.Long.fromValue(object.t)).unsigned = false;
                    else if (typeof object.t === "string")
                        message.t = parseInt(object.t, 10);
                    else if (typeof object.t === "number")
                        message.t = object.t;
                    else if (typeof object.t === "object")
                        message.t = new $util.LongBits(object.t.low >>> 0, object.t.high >>> 0).toNumber();
                if (object.o != null)
                    message.o = String(object.o);
                if (object.c != null)
                    message.c = String(object.c);
                if (object.h != null)
                    message.h = String(object.h);
                if (object.l != null)
                    message.l = String(object.l);
                if (object.a != null)
                    message.a = String(object.a);
                if (object.q != null)
                    message.q = String(object.q);
                if (object.ro != null)
                    message.ro = String(object.ro);
                if (object.rc != null)
                    message.rc = String(object.rc);
                if (object.rh != null)
                    message.rh = String(object.rh);
                if (object.rl != null)
                    message.rl = String(object.rl);
                return message;
            };

            WsKLine.toObject = function toObject(message, options) {
                if (!options)
                    options = {};
                var object = {};
                if (options.defaults) {
                    object.symbol = "";
                    object.interval = options.enums === String ? "UNKNOWN" : 0;
                    if ($util.Long) {
                        var long = new $util.Long(0, 0, false);
                        object.t = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : long;
                    } else
                        object.t = options.longs === String ? "0" : 0;
                    object.o = "";
                    object.c = "";
                    object.h = "";
                    object.l = "";
                    object.a = "";
                    object.q = "";
                }
                if (message.symbol != null && message.hasOwnProperty("symbol"))
                    object.symbol = message.symbol;
                if (message.interval != null && message.hasOwnProperty("interval"))
                    object.interval = options.enums === String ? $root.bydfi.contract.Interval[message.interval] === undefined ? message.interval : $root.bydfi.contract.Interval[message.interval] : message.interval;
                if (message.t != null && message.hasOwnProperty("t"))
                    if (typeof message.t === "number")
                        object.t = options.longs === String ? String(message.t) : message.t;
                    else
                        object.t = options.longs === String ? $util.Long.prototype.toString.call(message.t) : options.longs === Number ? new $util.LongBits(message.t.low >>> 0, message.t.high >>> 0).toNumber() : message.t;
                if (message.o != null && message.hasOwnProperty("o"))
                    object.o = message.o;
                if (message.c != null && message.hasOwnProperty("c"))
                    object.c = message.c;
                if (message.h != null && message.hasOwnProperty("h"))
                    object.h = message.h;
                if (message.l != null && message.hasOwnProperty("l"))
                    object.l = message.l;
                if (message.a != null && message.hasOwnProperty("a"))
                    object.a = message.a;
                if (message.q != null && message.hasOwnProperty("q"))
                    object.q = message.q;
                if (message.ro != null && message.hasOwnProperty("ro")) {
                    object.ro = message.ro;
                    if (options.oneofs)
                        object._ro = "ro";
                }
                if (message.rc != null && message.hasOwnProperty("rc")) {
                    object.rc = message.rc;
                    if (options.oneofs)
                        object._rc = "rc";
                }
                if (message.rh != null && message.hasOwnProperty("rh")) {
                    object.rh = message.rh;
                    if (options.oneofs)
                        object._rh = "rh";
                }
                if (message.rl != null && message.hasOwnProperty("rl")) {
                    object.rl = message.rl;
                    if (options.oneofs)
                        object._rl = "rl";
                }
                return object;
            };

            WsKLine.prototype.toJSON = function toJSON() {
                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
            };

            return WsKLine;
        })();

        return contract;
    })();

    return bydfi;
})();

module.exports = $root;
