<?php
namespace ccxt\pro;

// native php regression test, hand-written.
//
// `test_order_book.php` is GENERATED from `ts/src/pro/test/base/test.orderBook.ts`
// and cannot see the php-only parallel index of php/pro/OrderBookSide.php. here
// every side type replays the same deltas as a plain reference that searches and
// splices on each insert, and the index, the rows, the hashmap and the thrown
// exceptions must stay identical after every single delta.
//
// Wired into `php/pro/test/base/tests_init.php`, which is hand-written.

include_once (__DIR__.'/../../../../ccxt.php');

// a plain conditional and not assert(), which zend.assertions=-1 compiles out
$GLOBALS['order_book_php_checks'] = 0;

function order_book_check($condition, $message) {
    $GLOBALS['order_book_php_checks'] = $GLOBALS['order_book_php_checks'] + 1;
    if (!$condition) {
        throw new \Exception('php OrderBookSide regression FAILED: ' . $message);
    }
}

// the reference: no shortcuts, a full binary search and a splice of both arrays
class ReferenceOrderBookSide {
    public $index = array();
    public $rows = array();
    public $hashmap = array();
    public $kind;
    public $negate;
    public $depth;

    public function __construct($kind, $negate, $depth = null) {
        $this->kind = $kind;
        $this->negate = $negate;
        $this->depth = $depth ? $depth : PHP_INT_MAX;
    }

    public function search($x) {
        $low = 0;
        $high = count($this->index) - 1;
        while ($low <= $high) {
            $mid = intdiv($low + $high, 2);
            if ($this->index[$mid] - $x < 0) {
                $low = $mid + 1;
            } else {
                $high = $mid - 1;
            }
        }
        return $low;
    }

    public function insert($index, $index_price, $delta) {
        array_splice($this->index, $index, 0, $index_price);
        array_splice($this->rows, $index, 0, array($delta));
    }

    public function remove($index) {
        array_splice($this->index, $index, 1);
        array_splice($this->rows, $index, 1);
    }

    public function find($id, $index_price) {
        $index = $this->search($index_price);
        while ($index < count($this->rows) && $this->rows[$index][2] != $id) {
            $index++;
        }
        return $index;
    }

    public function storeArray($delta) {
        if ($this->kind === 'indexed') {
            $this->storeById($delta);
        } else {
            $this->storeByPrice($delta);
        }
    }

    public function storeByPrice($delta) {
        $counted = $this->kind === 'counted';
        $index_price = $this->negate ? -$delta[0] : $delta[0];
        $index = $this->search($index_price);
        $exists = $index < count($this->index) && $this->index[$index] === $index_price;
        if ($delta[1] && (!$counted || $delta[2])) {
            if ($exists) {
                $this->rows[$index][1] = $delta[1];
                if ($counted) {
                    $this->rows[$index][2] = $delta[2];
                }
            } else {
                $this->insert($index, $index_price, $delta);
            }
        } elseif ($exists) {
            $this->remove($index);
        }
        $this->checkAligned();
    }

    public function storeById($delta) {
        $id = $delta[2];
        $index_price = $delta[0];
        if ($index_price !== null && $this->negate) {
            $index_price = -$index_price;
        }
        $known = array_key_exists($id, $this->hashmap);
        if ($delta[1]) {
            if ($known) {
                $old_price = $this->hashmap[$id];
                $index_price = $index_price ? $index_price : $old_price;
                $delta[0] = abs($index_price);
                $index = $this->find($id, $old_price);
                if ($index < count($this->rows)) {
                    if ($index_price === $old_price) {
                        $this->rows[$index] = $delta;
                        $this->checkAligned();
                        return;
                    }
                    $this->remove($index);
                }
            }
            $this->hashmap[$id] = $index_price;
            $index = $this->search($index_price);
            while ($index < count($this->index) && $this->index[$index] == $index_price && $this->rows[$index][2] < $id) {
                $index++;
            }
            $this->insert($index, $index_price, $delta);
            $this->checkAligned();
        } elseif ($known) {
            $index = $this->find($id, $this->hashmap[$id]);
            if ($index < count($this->rows)) {
                $this->remove($index);
            }
            unset($this->hashmap[$id]);
            $this->checkAligned();
        }
    }

    public function limit() {
        $difference = count($this->rows) - $this->depth;
        if ($difference > 0) {
            if ($this->kind === 'indexed') {
                foreach (array_slice($this->rows, -$difference) as $row) {
                    unset($this->hashmap[$row[2]]);
                }
            }
            array_splice($this->index, -$difference);
            array_splice($this->rows, -$difference);
        }
        $this->checkAligned();
    }

    public function checkAligned() {
        assert(count($this->index) === count($this->rows), 'reference index and rows desynced');
    }
}

function order_book_side_types() {
    return array(
        array(Asks::class, 'plain', false),
        array(Bids::class, 'plain', true),
        array(CountedAsks::class, 'counted', false),
        array(CountedBids::class, 'counted', true),
        array(IndexedAsks::class, 'indexed', false),
        array(IndexedBids::class, 'indexed', true),
    );
}

// the class of whatever $fn throws, a warning included, or null
function order_book_outcome($fn) {
    set_error_handler(function ($severity, $text) {
        throw new \ErrorException($text);
    });
    try {
        $fn();
        return null;
    } catch (\Throwable $e) {
        return get_class($e);
    } finally {
        restore_error_handler();
    }
}

// serialize() also tells 1 from 1.0 and 0.0 from -0.0
function order_book_compare($side, $reference, $message) {
    order_book_check(serialize($side->index) === serialize($reference->index), $message . ' - index');
    order_book_check(serialize($side->getArrayCopy()) === serialize($reference->rows), $message . ' - rows');
    if ($reference->kind === 'indexed') {
        order_book_check(serialize($side->hashmap) === serialize($reference->hashmap), $message . ' - hashmap');
    }
}

function order_book_replay($deltas, $label, $depth = null) {
    foreach (order_book_side_types() as list($class, $kind, $negate)) {
        $side = new $class(array(), $depth);
        $reference = new ReferenceOrderBookSide($kind, $negate, $depth);
        foreach ($deltas as $i => $delta) {
            $message = $class . ' ' . $label . ' step ' . $i;
            if ($delta === 'limit') {
                $actual = order_book_outcome(function () use ($side) { $side->limit(); });
                $expected = order_book_outcome(function () use ($reference) { $reference->limit(); });
            } else {
                $actual = order_book_outcome(function () use ($side, $delta) { $side->storeArray($delta); });
                $expected = order_book_outcome(function () use ($reference, $delta) { $reference->storeArray($delta); });
            }
            order_book_check($actual === $expected, $message . ' - threw ' . var_export($actual, true) . ' instead of ' . var_export($expected, true));
            order_book_compare($side, $reference, $message);
        }
    }
}

function order_book_rows($prices) {
    $rows = array();
    foreach (array_values($prices) as $i => $price) {
        $rows[] = array($price, $i + 1, 'id' . $i);
    }
    return $rows;
}

// ----------------------------------------------------------------------------

function test_php_order_book_snapshots() {
    $prices = array();
    for ($i = 0; $i < 60; $i++) {
        $prices[] = 100 + $i * 0.5;
    }
    $duplicates = array();
    foreach ($prices as $price) {
        $duplicates[] = $price;
        $duplicates[] = $price;
    }
    $snapshots = array(
        'ascending' => $prices,
        'descending' => array_reverse($prices),
        'ascending duplicates' => $duplicates,
        'descending duplicates' => array_reverse($duplicates),
        'one price' => array(5.5, 5.5, 5.5),
        'signs and zeros' => array(-2, -1.5, -0.0, 0.0, 0, 1, 1.5),
        'integers and floats' => array(1, 1.0, 1.5, 2, 2.0, 3.0, 3),
        // NAN leaves the index unsorted, the search must still take the same path
        'not a number' => array(1, 2, NAN, 5, 3, 9, NAN, 12, 4),
        'infinities' => array(-INF, -PHP_FLOAT_MAX, -1.5, 0.0, 1.5, PHP_FLOAT_MAX, INF, INF, -INF),
        'large int and float' => array(PHP_INT_MIN, 9007199254740992, 9007199254740993, 9007199254740992.0, PHP_INT_MAX - 1, PHP_INT_MAX),
        'strings and floats' => array('1.5', 1.5, '2', 2, '10', '9', 9.5, '0010', 10.0),
    );
    foreach ($snapshots as $label => $snapshot) {
        $rows = order_book_rows($snapshot);
        order_book_replay($rows, $label);
        // trimmed, then changed on and behind the trimmed tail
        $deltas = array_merge($rows, array('limit'), $rows, array('limit'));
        foreach ($rows as $row) {
            $deltas[] = array($row[0], 0, $row[2]);
        }
        order_book_replay($deltas, $label . ' trimmed', 3);
        foreach (order_book_side_types() as list($class, $kind, $negate)) {
            $reference = new ReferenceOrderBookSide($kind, $negate);
            foreach ($rows as $row) {
                $reference->storeArray($row);
            }
            order_book_compare(new $class($rows), $reference, $class . ' ' . $label . ' constructor');
        }
    }
}

function test_php_order_book_malformed_prices() {
    // a null or an array as the price desyncs the asks, and appending it to the
    // index would hide that from assertIndexAligned
    foreach (array(null, false, true, '', 'abc', array(), array(1, 2)) as $price) {
        $label = 'malformed ' . json_encode($price);
        $malformed = array($price, 7, 'bad');
        order_book_replay(array($malformed), $label . ' alone');
        order_book_replay(array($malformed, array(1.5, 1, 'e'), array(5, 1, 'a'), array(6, 1, 'b'), array(4, 1, 'c')), $label . ' first');
        order_book_replay(array(array(5, 1, 'a'), array(6, 1, 'b'), $malformed, array(7, 1, 'c'), array(4, 1, 'd'), array(5, 0, 'a'), 'limit'), $label . ' last', 2);
        order_book_replay(array(array(-6, 1, 'a'), array(-5, 1, 'b'), $malformed, array(-4, 1, 'c'), array(1, 1, 'd')), $label . ' above negatives');
        // a known id without a price keeps its old price
        order_book_replay(array(array(5, 1, 'a'), array($price, 2, 'a'), array($price, 0, 'a')), $label . ' known id');
    }
    // splicing NAN into the index warns on php 8.5, an empty side included
    order_book_replay(array(array(NAN, 7, 'a')), 'not a number alone');
    order_book_replay(array(array(5, 1, 'a'), array(6), array(6, 1), array(7, 1, 'c')), 'short rows');
    order_book_replay(array(array(5, null, 'a'), array(6, '0', 'b'), array(6, '1', 'b'), array(6, '', 'b')), 'malformed sizes');
}

function test_php_order_book_random_deltas() {
    mt_srand(29862);
    $sizes = array(0, 0, 1, 2.5, '3');
    for ($sequence = 0; $sequence < 40; $sequence++) {
        $mixed = $sequence % 2 === 1;
        $deltas = array();
        for ($i = 0; $i < 60; $i++) {
            $price = mt_rand(-5, 25);
            $form = $mixed ? mt_rand(0, 2) : 0;
            if ($form === 1) {
                $price = $price / 2;
            } elseif ($form === 2) {
                $price = (string) $price;
            }
            $deltas[] = array($price, $sizes[mt_rand(0, 4)], (string) mt_rand(0, 30));
            if (mt_rand(0, 9) === 0) {
                $deltas[] = 'limit';
            }
        }
        order_book_replay($deltas, 'random sequence ' . $sequence, mt_rand(0, 12));
    }
}

function test_php_order_book_appends_do_not_alias() {
    // an append writes into the live arrays, which copies taken earlier must not see
    $rows = order_book_rows(array(1, 2, 3));
    foreach (order_book_side_types() as list($class, $kind, $negate)) {
        $side = new $class($rows);
        $others = array($side->getArrayCopy(), $side->copy(), clone $side);
        $index = $side->index;
        $before = json_encode($others);
        $side->storeArray(array($negate ? 0.5 : 9, 1, 'new'));
        order_book_check(count($side) === 4, $class . ' must hold the appended row');
        order_book_check(count($index) === 3, $class . ' append must not reach an index copied earlier');
        order_book_check(json_encode($others) === $before, $class . ' append must not reach earlier copies');
    }
}

function test_php_order_book_reset() {
    // reset() empties the sides from the outside and stores into them again
    $books = array(
        'plain' => new OrderBook(array(), 4),
        'counted' => new CountedOrderBook(array(), 4),
        'indexed' => new IndexedOrderBook(array(), 4),
    );
    $asks = order_book_rows(array(11, 12, 13, 14, 15, 16));
    $bids = order_book_rows(array(10, 9, 8, 7, 6, 5));
    foreach ($books as $kind => $book) {
        for ($round = 0; $round < 3; $round++) {
            $book->reset(array('asks' => $asks, 'bids' => $bids, 'symbol' => null, 'nonce' => $round, 'timestamp' => null));
            $book->limit();
            order_book_check($book['asks']->getArrayCopy() === array_slice($asks, 0, 4), $kind . ' asks after reset ' . $round);
            order_book_check($book['bids']->getArrayCopy() === array_slice($bids, 0, 4), $kind . ' bids after reset ' . $round);
            order_book_check($book['asks']->index === array(11, 12, 13, 14), $kind . ' asks index after reset ' . $round);
            order_book_check($book['bids']->index === array(-10, -9, -8, -7), $kind . ' bids index after reset ' . $round);
        }
    }
    // indexed reset() drops old order ids so dropped or moved ids stay aligned
    $indexed = new IndexedOrderBook(array(), 4);
    $indexed->reset(array(
        'asks' => array(array(101, 1, 'a1'), array(102, 1, 'a2'), array(103, 1, 'a3'), array(104, 1, 'a4'), array(105, 1, 'a5')),
        'bids' => array(array(100, 1, 'b1'), array(99, 1, 'b2'), array(98, 1, 'b3'), array(97, 1, 'b4'), array(96, 1, 'b5')),
        'symbol' => 'BTC/USDT', 'nonce' => 1, 'timestamp' => 1000,
    ));
    $indexed->limit();
    order_book_check(count($indexed['asks']->hashmap) === 4 && count($indexed['bids']->hashmap) === 4, 'indexed hashmap trimmed on limit');
    $indexed->reset(array(
        'asks' => array(array(103, 5, 'a1'), array(106, 2, 'a6')),
        'bids' => array(array(99, 5, 'b1'), array(95, 2, 'b6')),
        'symbol' => 'BTC/USDT', 'nonce' => 2, 'timestamp' => 2000,
    ));
    $indexed['asks']->storeArray(array(102, 0, 'a2'));
    $indexed['asks']->storeArray(array(107, 3, 'a2'));
    $indexed['asks']->storeArray(array(103, 0, 'a1'));
    $indexed['bids']->storeArray(array(98, 0, 'b2'));
    $indexed['bids']->storeArray(array(94, 3, 'b2'));
    $indexed['bids']->storeArray(array(99, 0, 'b1'));
    order_book_check($indexed['asks']->getArrayCopy() === array(array(106, 2, 'a6'), array(107, 3, 'a2')), 'indexed asks after reset deltas');
    order_book_check($indexed['asks']->hashmap === array('a6' => 106, 'a2' => 107), 'indexed asks hashmap after reset deltas');
    order_book_check($indexed['bids']->getArrayCopy() === array(array(95, 2, 'b6'), array(94, 3, 'b2')), 'indexed bids after reset deltas');
    order_book_check($indexed['bids']->hashmap === array('b6' => -95, 'b2' => -94), 'indexed bids hashmap after reset deltas');
    $indexed->reset(array());
    order_book_check(count($indexed['asks']) === 0 && $indexed['asks']->hashmap === array(), 'indexed empty reset asks');
    order_book_check(count($indexed['bids']) === 0 && $indexed['bids']->hashmap === array(), 'indexed empty reset bids');
}

function test_php_order_book_bulk_load() {
    // partial-prefix bailouts, non-list arrays, generators, and copy parity
    $cases = array(
        'trailing zero' => array(array(10.0, 1, 'a'), array(11.0, 2, 'b'), array(12.0, 3, 'c'), array(12.0, 0, 'c')),
        'trailing dup id' => array(array(10.0, 1, 'a'), array(11.0, 2, 'b'), array(12.0, 9, 'a')),
        'int and string id' => array(array(10.0, 1, 123), array(11.0, 2, '123')),
        'nontransitive ids' => array(array(100, 1, '2'), array(100, 1, '10'), array(100, 1, '10a')),
        'non-list keys' => array(5 => array(10.0, 1, 'a'), 9 => array(11.0, 2, 'b')),
        'nan mid snapshot' => array(array(1, 1, 'a'), array(NAN, 1, 'b'), array(0.5, 1, 'c'), array(5, 1, 'd')),
        'mixed int float' => array(array(1, 10, 'a'), array(1.0, 20, 'b')),
    );
    foreach ($cases as $label => $rows) {
        foreach (order_book_side_types() as list($class, $kind, $negate)) {
            $reference = new ReferenceOrderBookSide($kind, $negate);
            foreach ($rows as $row) {
                $reference->storeArray($row);
            }
            $side = new $class($rows);
            order_book_compare($side, $reference, $class . ' bulk ' . $label);
            // copy() must match rebuilding from the copied rows
            $ref_copy = new ReferenceOrderBookSide($kind, $negate);
            foreach ($reference->rows as $row) {
                $ref_copy->storeArray($row);
            }
            order_book_compare($side->copy(), $ref_copy, $class . ' copy ' . $label);
        }
    }
    // generator input and partial state preserved before a short-row exception
    foreach (order_book_side_types() as list($class, $kind, $negate)) {
        $rows = array(array(10.0, 1, 'a'), array(20.0, 2, 'b'), array(30.0, 3, 'c'));
        $gen = (function () use ($rows) { foreach ($rows as $row) { yield $row; } })();
        $reference = new ReferenceOrderBookSide($kind, $negate);
        foreach ($rows as $row) {
            $reference->storeArray($row);
        }
        order_book_compare(new $class($gen), $reference, $class . ' generator');
    }
    $bad = array(array(10.0, 1), array(11.0, 2), array(12.0));
    $side = new Asks();
    $ref = new ReferenceOrderBookSide('plain', false);
    $actual = order_book_outcome(function () use ($side, $bad) { $side->storeArrays($bad); });
    $expected = order_book_outcome(function () use ($ref, $bad) { foreach ($bad as $d) { $ref->storeArray($d); } });
    order_book_check($actual === $expected && $actual === 'ErrorException', 'partial bulk exception class');
    order_book_compare($side, $ref, 'partial bulk state before exception');
    // mutating caller array after bulk load must not affect the stored side
    $input = array(array(10.0, 1.0), array(20.0, 2.0));
    $isolated = new Asks($input);
    $input[0][1] = 999.0;
    $input[] = array(30.0, 3.0);
    order_book_check(count($isolated) === 2 && $isolated[0][1] === 1.0, 'bulk input array isolation');
    // custom subclass overriding storeArray must not be bypassed
    $sub = new class(array(array(10.0, 1), array(20.0, 2))) extends Asks {
        public $calls = 0;
        public function storeArray($delta) {
            $this->calls++;
            parent::storeArray($delta);
        }
    };
    order_book_check($sub->calls === 2 && count($sub) === 2, 'custom subclass storeArray invoked');
}

function test_php_order_book_unset_tail_keys() {
    // explicit index assignment keeps contiguous list keys even after tail unset
    foreach (array('pop', 'unset') as $mode) {
        $side = new Asks(array(array(1, 1), array(2, 1), array(3, 1)));
        unset($side[2]);
        if ($mode === 'pop') {
            array_pop($side->index);
        } else {
            unset($side->index[2]);
        }
        $side->storeArray(array(4, 1));
        order_book_check(array_keys($side->getArrayCopy()) === array(0, 1, 2), 'tail unset row keys (' . $mode . ')');
        order_book_check(array_keys($side->index) === array(0, 1, 2), 'tail unset index keys (' . $mode . ')');
    }
}

function test_php_order_book_side_clear() {
    foreach (order_book_side_types() as list($class, $kind, $negate)) {
        $rows = array();
        for ($i = 0; $i < 5; $i++) {
            $price = $negate ? (100 - $i) : (101 + $i);
            if ($kind === 'plain') {
                $rows[] = array($price, $i + 1);
            } elseif ($kind === 'counted') {
                $rows[] = array($price, $i + 1, $i + 1);
            } else {
                $rows[] = array($price, $i + 1, 'id' . $i);
            }
        }
        $side = new $class($rows);
        $side->clear();
        order_book_check(count($side) === 0, $class . ' clear rows');
        order_book_check($side->index === array(), $class . ' clear index');
        if ($kind === 'indexed') {
            order_book_check($side->hashmap === array(), $class . ' clear hashmap');
            // deleting or reusing a cleared id must stay aligned
            $side->storeArray(array($rows[0][0], 0, 'id0'));
            order_book_check(count($side) === 0 && $side->index === array() && $side->hashmap === array(), $class . ' delete cleared id');
            $side->storeArray(array($rows[0][0], 9, 'id0'));
            $expected_price = $negate ? -$rows[0][0] : $rows[0][0];
            order_book_check(count($side) === 1 && $side->hashmap === array('id0' => $expected_price), $class . ' reuse cleared id');
            $side->clear();
        }
        $side->clear();
        order_book_check(count($side) === 0 && $side->index === array(), $class . ' clear idempotent');
        // post-clear storeArray reuse (unsorted insertion)
        $ref_pair = new ReferenceOrderBookSide($kind, $negate);
        $side->storeArray($rows[1]);
        $side->storeArray($rows[0]);
        $ref_pair->storeArray($rows[1]);
        $ref_pair->storeArray($rows[0]);
        order_book_compare($side, $ref_pair, $class . ' storeArray after clear');
        // post-clear storeArrays bulk reuse
        $side->clear();
        $side->storeArrays($rows);
        $ref_bulk = new ReferenceOrderBookSide($kind, $negate);
        foreach ($rows as $row) {
            $ref_bulk->storeArray($row);
        }
        order_book_compare($side, $ref_bulk, $class . ' storeArrays after clear');
    }
}

function test_ws_order_book_php() {
    test_php_order_book_snapshots();
    test_php_order_book_malformed_prices();
    test_php_order_book_random_deltas();
    test_php_order_book_appends_do_not_alias();
    test_php_order_book_reset();
    test_php_order_book_bulk_load();
    test_php_order_book_unset_tail_keys();
    test_php_order_book_side_clear();
    print('php OrderBookSide regression probes passed: ' . $GLOBALS['order_book_php_checks'] . " assertions\n");
}
