<?php

namespace ccxt\base\exchanges;

use ccxt\NotSupported;

trait BydfiExchangeTrait {
    public function decode_bydfi_spot($msg) {
        if (!class_exists(\Google\Protobuf\Internal\Message::class)) {
            throw new NotSupported($this->id . " requires Google Protobuf PHP runtime to decode message. Install it via Composer: composer require google/protobuf");
        }
        $wrapper = new \ccxt\protobuf\bydfi\PushDataV3ApiWrapper();
        $wrapper->mergeFromString($msg);
        return json_decode($wrapper->serializeToJsonString(), true);
    }

    public function decode_bydfi_contract($msg) {
        if (!class_exists(\Google\Protobuf\Internal\Message::class)) {
            throw new NotSupported($this->id . " requires Google Protobuf PHP runtime to decode message. Install it via Composer: composer require google/protobuf");
        }
        $wrapper = new \ccxt\protobuf\bydfi\contract\ContractWrapper();
        $wrapper->mergeFromString($msg);
        return json_decode($wrapper->serializeToJsonString(), true);
    }
}
