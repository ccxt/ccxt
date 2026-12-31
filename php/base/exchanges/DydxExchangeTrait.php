<?php

namespace ccxt\base\exchanges;

use ccxt\NotSupported;

trait DydxExchangeTrait {

    public function load_dydx_protos() {
        throw new NotSupported('Dydx currently does not support create order / transfer asset in PHP language');
    }

    public function to_dydx_long($numStr) {
        throw new NotSupported('Dydx currently does not support create order / transfer asset in PHP language');
    }

    public function retrieve_dydx_credentials($entropy) {
        throw new NotSupported('Dydx currently does not support create order / transfer asset in PHP language');
    }

    public function encode_dydx_tx_for_simulation(
        $message,
        $memo,
        $sequence,
        $publicKey
    ) {
        throw new NotSupported('Dydx currently does not support create order / transfer asset in PHP language');
    }

    public function encode_dydx_tx_for_signing(
        $message,
        $memo,
        $chainId,
        $account,
        $authenticators,
        $fee
    ) {
        throw new NotSupported('Dydx currently does not support create order / transfer asset in PHP language');
    }

    public function encode_dydx_tx_raw($signDoc, $signature) {
        throw new NotSupported('Dydx currently does not support create order / transfer asset in PHP language');
    }
}
