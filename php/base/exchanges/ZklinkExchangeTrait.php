<?php

namespace ccxt\base\exchanges;

use ccxt\NotSupported;

trait ZklinkExchangeTrait {

    public function get_zk_contract_signature_obj($seed, $params = array()) {
        throw new NotSupported('Apex currently does not support create order in PHP language');
    }

    public function get_zk_transfer_signature_obj($seed, $params = array()) {
        throw new NotSupported('Apex currently does not support transfer asset in PHP language');
    }
}
