<?php

namespace ccxt\pro;

class OrderBook extends \ArrayObject implements \JsonSerializable {
    public $cache;

    public function __construct($snapshot = array(), $depth = null) {
        $this->cache = array();

        $depth = $depth ? $depth : PHP_INT_MAX;

        $defaults = array(
            'bids' => array(),
            'asks' => array(),
            'timestamp' => null,
            'datetime' => null,
            'nonce' => null,
            'symbol' => null,
        );
        parent::__construct(array_merge($defaults, $snapshot));
        if (!($this['asks'] instanceof OrderBookSide)) {
            $this['asks'] = new Asks($this['asks'], $depth);
        }
        if (!($this['bids'] instanceof OrderBookSide)) {
            $this['bids'] = new Bids($this['bids'], $depth);
        }
        $this['datetime'] = \ccxt\Exchange::iso8601($this['timestamp']);
    }

    public function jsonSerialize() : array {
        return $this->getArrayCopy();
    }

    public function limit() {
        $this['asks']->limit();
        $this['bids']->limit();
        return $this;
    }

    public function reset($snapshot = array()) {
        // phantom FLOAT_MAX sentinels desynced index vs data (+2 at every reset) and corrupted
        // books under limit() - real prices left in the index tail with no data rows behind them,
        // producing {"1": size} rows and stale levels, see https://github.com/ccxt/ccxt/issues/26967
        $this['asks']->index = array();
        $this['asks']->exchangeArray(array());
        if ($this['asks'] instanceof IndexedOrderBookSide) {
            $this['asks']->hashmap = array();
        }
        if (array_key_exists('asks', $snapshot) && is_array($snapshot['asks'])) {
            foreach ($snapshot['asks'] as $delta) {
                $this['asks']->storeArray ($delta);
            }
        }
        $this['bids']->index = array();
        $this['bids']->exchangeArray(array());
        if ($this['bids'] instanceof IndexedOrderBookSide) {
            $this['bids']->hashmap = array();
        }
        if (array_key_exists('bids', $snapshot) && is_array($snapshot['bids'])) {
            foreach ($snapshot['bids'] as $delta) {
                $this['bids']->storeArray ($delta);
            }
        }
        @$this['symbol'] = $snapshot['symbol'];
        @$this['nonce'] = $snapshot['nonce'];
        @$this['timestamp'] = $snapshot['timestamp'];
        $this['datetime'] = \ccxt\Exchange::iso8601($this['timestamp']);
        // prediction-market identity — only attach when present, so crypto books are unchanged
        if (array_key_exists('outcome', $snapshot)) {
            $this['outcome'] = $snapshot['outcome'];
            $this['outcomeId'] = $snapshot['outcomeId'];
            $this['market'] = $snapshot['market'];
            // prediction books are keyed by `outcome`; drop the unused `symbol` to match the REST shape
            unset($this['symbol']);
        }
    }

    public function copy() {
        $snapshot = array();
        if (array_key_exists('outcome', $this)) {
            $snapshot['outcome'] = @$this['outcome'];
            $snapshot['outcomeId'] = @$this['outcomeId'];
            $snapshot['market'] = @$this['market'];
        } else {
            $snapshot['symbol'] = @$this['symbol'];
        }
        $copy = new static($snapshot, $this['asks']->depth);
        $copy['asks'] = $this['asks']->copy();
        $copy['bids'] = $this['bids']->copy();
        $copy['nonce'] = @$this['nonce'];
        $copy['timestamp'] = @$this['timestamp'];
        $copy['datetime'] = @$this['datetime'];
        return $copy;
    }

    public function update($snapshot) {
        $nonce = @$snapshot['nonce'];
        if ($nonce !== null && $this['nonce'] !== null && $nonce < $this['nonce']) {
            return $this;
        }
        return @$this->reset($snapshot);
    }
}

// ----------------------------------------------------------------------------
// overwrites absolute volumes at price levels
// or deletes price levels based on order counts (3rd value in a bidask delta)

class CountedOrderBook extends OrderBook {
    public function __construct($snapshot = array(), $depth = null) {
        $snapshot['asks'] = new CountedAsks(array_key_exists('asks', $snapshot) ? $snapshot['asks'] : array(), $depth);
        $snapshot['bids'] = new CountedBids(array_key_exists('bids', $snapshot) ? $snapshot['bids'] : array(), $depth);
        parent::__construct($snapshot);
    }
}

// ----------------------------------------------------------------------------
// indexed by order ids (3rd value in a bidask delta)

class IndexedOrderBook extends OrderBook {
    public function __construct($snapshot = array(), $depth = null) {
        $snapshot['asks'] = new IndexedAsks(array_key_exists('asks', $snapshot) ? $snapshot['asks'] : array(), $depth);
        $snapshot['bids'] = new IndexedBids(array_key_exists('bids', $snapshot) ? $snapshot['bids'] : array(), $depth);
        parent::__construct($snapshot);
    }
}

