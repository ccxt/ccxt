<?php

namespace ccxt\pro;

use function abs;
use function array_is_list;
use function array_key_exists;
use function array_slice;
use function array_splice;
use function count;
use function is_array;
use function is_float;
use function is_int;
use function is_scalar;
use function is_string;

function bisectLeft($arr, $x) {
    $low = 0;
    $high = count($arr) - 1;
    while ($low <= $high) {
        $mid = ($low + $high) >> 1;
        if ($arr[$mid] - $x < 0) $low = $mid + 1;
        else $high = $mid - 1;
    }
    return $low;
}

const tmp = array();

class OrderBookSide extends \ArrayObject implements \JsonSerializable {
    public $index;
    public $depth;

    public function __construct($deltas = array(), $depth = null) {
        parent::__construct();
        $this->depth = $depth ? $depth : PHP_INT_MAX;
        $this->index = array();

        $this->storeArrays($deltas);
    }

    // loads a strictly sorted prefix into an empty side in one pass and
    // delegates any remaining rows to storeArray; subclasses fall through
    public function storeArrays($deltas) {
        if ($deltas === array()) {
            return;
        }
        if (is_array($deltas) && array_is_list($deltas) && count($this->index) === 0 && parent::count() === 0 && (static::class === Asks::class || static::class === Bids::class)) {
            $n = count($deltas);
            $side = static::$side;
            $index = array();
            $i = 0;
            $prev = 0;
            for (; $i < $n; $i++) {
                $delta = $deltas[$i];
                if (!is_array($delta) || !isset($delta[0], $delta[1])) {
                    break;
                }
                $price = $delta[0];
                if ((!is_float($price) && !is_int($price)) || !$delta[1]) {
                    break;
                }
                $index_price = $side ? -$price : $price;
                if ($i > 0 ? !($prev < $index_price) : ($index_price !== $index_price)) {
                    break;
                }
                $index[] = $index_price;
                $prev = $index_price;
            }
            if ($i > 0) {
                $this->index = $index;
                $this->exchangeArray($i === $n ? $deltas : array_slice($deltas, 0, $i));
            }
            for (; $i < $n; $i++) {
                $this->storeArray($deltas[$i]);
            }
            return;
        }
        foreach ($deltas as $delta) {
            $this->storeArray($delta);
        }
    }

    protected function insertRow($index, $index_price, $row) {
        // array_splice inserts nothing into the index for a null price, so only
        // a scalar price landing at the end of both arrays can be appended; NAN,
        // unequal to itself, takes the splice too, which warns about it on php 8.5
        if (is_scalar($index_price) && $index_price === $index_price && $index === count($this->index) && $index === parent::count()) {
            $this->index[$index] = $index_price;
            $this[$index] = $row;
            return;
        }
        array_splice($this->index, $index, 0, $index_price);
        $this->exchangeArray(self::spliceRows($this->exchangeArray(tmp), $index, 0, array($row)));
    }

    protected function deleteRow($index) {
        array_splice($this->index, $index, 1);
        $this->exchangeArray(self::spliceRows($this->exchangeArray(tmp), $index, 1));
    }

    // exchangeArray copies an array that is still held by a variable, so the
    // rows are passed on as a temporary instead of through a local
    private static function spliceRows($rows, $index, $length, $replacement = tmp) {
        array_splice($rows, $index, $length, $replacement);
        return $rows;
    }

    public function store_array($delta) {
        return $this->storeArray($delta);
    }

    public function storeArray($delta) {
        $price = $delta[0];
        $size = $delta[1];
        $index_price = static::$side ? -$price : $price;
        $index = bisectLeft($this->index, $index_price);
        if ($size) {
            if ($index < count($this->index) && $this->index[$index] === $index_price) {
                $row = $this[$index];
                $row[1] = $size;
                $this[$index] = $row;
            } else {
                $this->insertRow($index, $index_price, $delta);
            }
        } elseif ($index < count($this->index) && $this->index[$index] === $index_price) {
            // delete from index and self
            $this->deleteRow($index);
        }
        $this->assertIndexAligned();
    }

    public function store($price, $size, $id = null) {
        $this->storeArray(array($price, $size));
    }

    protected function assertIndexAligned() {
        // the parallel index and data arrays have exactly one invariant and a
        // desync surfaces as corruption only several mutations later, so trip
        // at the first desynced mutation instead; zero cost in production,
        // zend.assertions set to -1 compiles asserts out, see
        // https://github.com/ccxt/ccxt/pull/29603 and
        // https://github.com/ccxt/ccxt/issues/26967
        assert(count($this->index) === parent::count(), 'ccxt OrderBookSide index and data desynced: index=' . count($this->index) . ' data=' . parent::count());
    }

    public function copy() {
        return new static($this->getArrayCopy(), $this->depth);
    }

    public function limit() {
        $difference = count($this) - $this->depth;
        if ($difference > 0) {
            $this->index = array_slice($this->index, 0, -$difference);
            $this->exchangeArray(array_slice($this->exchangeArray(tmp), 0, -$difference));
        }
        $this->assertIndexAligned();
    }

    public function clear() {
        $this->index = array();
        $this->exchangeArray(array());
    }

    public function JsonSerialize () : array {
        return $this->getArrayCopy();
    }

    #[\ReturnTypeWillChange]
    public function __debugInfo() {

        $default = parent::__debugInfo(); // TODO: Change the autogenerated stub
        // unset($default['index']);
        return $default;
    }
}

// ----------------------------------------------------------------------------
// overwrites absolute volumes at price levels
// or deletes price levels based on order counts (3rd value in a bidask delta)

class CountedOrderBookSide extends OrderBookSide {
    public function __construct($deltas = array(), $depth = null) {
        parent::__construct($deltas, $depth);
    }

    public function storeArrays($deltas) {
        if ($deltas === array()) {
            return;
        }
        if (is_array($deltas) && array_is_list($deltas) && count($this->index) === 0 && parent::count() === 0 && (static::class === CountedAsks::class || static::class === CountedBids::class)) {
            $n = count($deltas);
            $side = static::$side;
            $index = array();
            $i = 0;
            $prev = 0;
            for (; $i < $n; $i++) {
                $delta = $deltas[$i];
                if (!is_array($delta) || !isset($delta[0], $delta[1], $delta[2])) {
                    break;
                }
                $price = $delta[0];
                if ((!is_float($price) && !is_int($price)) || !$delta[1] || !$delta[2]) {
                    break;
                }
                $index_price = $side ? -$price : $price;
                if ($i > 0 ? !($prev < $index_price) : ($index_price !== $index_price)) {
                    break;
                }
                $index[] = $index_price;
                $prev = $index_price;
            }
            if ($i > 0) {
                $this->index = $index;
                $this->exchangeArray($i === $n ? $deltas : array_slice($deltas, 0, $i));
            }
            for (; $i < $n; $i++) {
                $this->storeArray($deltas[$i]);
            }
            return;
        }
        foreach ($deltas as $delta) {
            $this->storeArray($delta);
        }
    }

    public function store($price, $size, $id = null) {
        $this->storeArray(array($price, $size, $id));
    }

    public function storeArray($delta) {
        $price = $delta[0];
        $size = $delta[1];
        $count = $delta[2];
        $index_price = static::$side ? -$price : $price;
        $index = bisectLeft($this->index, $index_price);
        if ($size && $count) {
            if ($index < count($this->index) && $this->index[$index] === $index_price) {
                $row = $this[$index];
                $row[1] = $size;
                $row[2] = $count;
                $this[$index] = $row;
            } else {
                $this->insertRow($index, $index_price, $delta);
            }
        } elseif ($index < count($this->index) && $this->index[$index] === $index_price) {
            // delete from index and self
            $this->deleteRow($index);
        }
        $this->assertIndexAligned();
    }
}

// ----------------------------------------------------------------------------
// indexed by order ids (3rd value in a bidask delta)

class IndexedOrderBookSide extends OrderBookSide {
    public $hashmap;

    public function __construct($deltas = array(), $depth = PHP_INT_MAX) {
        $this->hashmap = array();
        parent::__construct($deltas, $depth);
    }

    public function storeArrays($deltas) {
        if ($deltas === array()) {
            return;
        }
        if (is_array($deltas) && array_is_list($deltas) && count($this->index) === 0 && parent::count() === 0 && count($this->hashmap) === 0 && (static::class === IndexedAsks::class || static::class === IndexedBids::class)) {
            $n = count($deltas);
            $side = static::$side;
            $index = array();
            $hashmap = array();
            $i = 0;
            $prev = 0;
            for (; $i < $n; $i++) {
                $delta = $deltas[$i];
                if (!is_array($delta) || !isset($delta[0], $delta[1], $delta[2])) {
                    break;
                }
                $price = $delta[0];
                $id = $delta[2];
                if ((!is_float($price) && !is_int($price)) || !$delta[1] || (!is_int($id) && !is_string($id)) || isset($hashmap[$id])) {
                    break;
                }
                $index_price = $side ? -$price : $price;
                if ($i > 0 ? !($prev < $index_price) : ($index_price !== $index_price)) {
                    break;
                }
                $index[] = $index_price;
                $hashmap[$id] = $index_price;
                $prev = $index_price;
            }
            if ($i > 0) {
                $this->index = $index;
                $this->hashmap = $hashmap;
                $this->exchangeArray($i === $n ? $deltas : array_slice($deltas, 0, $i));
            }
            for (; $i < $n; $i++) {
                $this->storeArray($deltas[$i]);
            }
            return;
        }
        foreach ($deltas as $delta) {
            $this->storeArray($delta);
        }
    }

    public function limit() {
        // remove the trimmed rows' ids from the hashmap before the trim,
        // python already did, php and js leaked them and the next delta for
        // a trimmed id walked off the live region, see the python
        // remove_index hook for the reference behavior
        $total = count($this);
        $difference = $total - $this->depth;
        if ($difference > 0) {
            for ($i = $total - $difference; $i < $total; $i++) {
                unset($this->hashmap[$this[$i][2]]);
            }
        }
        parent::limit();
    }

    public function clear() {
        parent::clear();
        $this->hashmap = array();
    }

    public function store($price, $size, $id = null) {
        $this->storeArray(array($price, $size, $id));
    }

    public function storeArray($delta) {
        $price = $delta[0];
        $size = $delta[1];
        $id = $delta[2];
        $index_price = null;
        if ($price !== null) {
            $index_price = static::$side ? -$price : $price;
        }
        if ($size) {
            if (array_key_exists($id, $this->hashmap)) {
                $old_price = $this->hashmap[$id];
                $index_price = $index_price ? $index_price : $old_price;
                // in case price is not set
                $delta[0] = abs($index_price);
                if ($index_price === $old_price) {
                    // bounded so a stale hashmap entry degrades to a clean
                    // reinsert below instead of walking off the live region
                    $index = bisectLeft($this->index, $index_price);
                    $total = count($this);
                    while ($index < $total && $this[$index][2] != $id) {
                        $index++;
                    }
                    if ($index < $total) {
                        $this[$index] = $delta;
                        $this->assertIndexAligned();
                        return;
                    }
                } else {
                    // remove old price from index, bounded, a stale
                    // hashmap entry has nothing to remove
                    $old_index = bisectLeft($this->index, $old_price);
                    $total = count($this);
                    while ($old_index < $total && $this[$old_index][2] != $id) {
                        $old_index++;
                    }
                    if ($old_index < $total) {
                        $this->deleteRow($old_index);
                    }
                }
            }
            // insert new price level into the orderbook
            $this->hashmap[$id] = $index_price;
            $index = bisectLeft($this->index, $index_price);
            while (array_key_exists($index, $this->index) && $this->index[$index] == $index_price && $this[$index][2] < $id) {
                $index++;
            }
            $this->insertRow($index, $index_price, $delta);
            $this->assertIndexAligned();
        } else if (array_key_exists($id, $this->hashmap)) {
            $old_price = $this->hashmap[$id];
            $index = bisectLeft($this->index, $old_price);
            $total = count($this);
            while ($index < $total && $this[$index][2] != $id) {
                $index++;
            }
            if ($index < $total) {
                $this->deleteRow($index);
            }
            unset($this->hashmap[$id]);
            $this->assertIndexAligned();
        }
    }
}

// ----------------------------------------------------------------------------
// a more elegant syntax is possible here, but native inheritance is portable

class Asks extends OrderBookSide { public static $side = false; }
class Bids extends OrderBookSide { public static $side = true; }
class CountedAsks extends CountedOrderBookSide { public static $side = false; }
class CountedBids extends CountedOrderBookSide { public static $side = true; }
class IndexedAsks extends IndexedOrderBookSide { public static $side = false; }
class IndexedBids extends IndexedOrderBookSide { public static $side = true; }

// ----------------------------------------------------------------------------
