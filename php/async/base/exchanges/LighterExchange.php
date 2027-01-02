<?php

namespace ccxt\async\base\exchanges;

use ccxt\base\exchanges\LighterExchangeTrait;
use React\Async;

class LighterExchange extends \ccxt\async\Exchange {
    use LighterExchangeTrait;

    public function load_lighter_library($path, $chainId, $privateKey, $apiKeyIndex, $accountIndex, $createClient = false) {
        return Async\async(function () use ($path, $chainId, $privateKey, $apiKeyIndex, $accountIndex, $createClient) {
            return $this->load_lighter_library_helper($path, $chainId, $privateKey, $apiKeyIndex, $accountIndex, $createClient);
        })();
    }
}
