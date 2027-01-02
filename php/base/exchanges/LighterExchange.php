<?php

namespace ccxt\base\exchanges;

class LighterExchange extends \ccxt\Exchange {
    use LighterExchangeTrait;

    public function load_lighter_library($path, $chainId, $privateKey, $apiKeyIndex, $accountIndex, $createClient = false) {
        return $this->load_lighter_library_helper($path, $chainId, $privateKey, $apiKeyIndex, $accountIndex, $createClient);
    }
}
