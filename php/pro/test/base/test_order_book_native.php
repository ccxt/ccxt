<?php
namespace ccxt\pro;

// Hand-written PHP regression suite for php/pro/OrderBookSide.php parallel index.
include_once __DIR__ . '/../../../../ccxt.php';

$GLOBALS['order_book_php_checks'] = 0;

function order_book_check($condition, $message) {
    $GLOBALS['order_book_php_checks']++;
    if (!$condition) {
        throw new \Exception('php OrderBookSide regression FAILED: ' . $message);
    }
}

class ReferenceOrderBookSide {
    public $index = [], $rows = [], $hashmap = [], $kind, $negate, $depth;
    public function __construct($kind, $negate, $depth = null) {
        $this->kind = $kind;
        $this->negate = $negate;
        $this->depth = $depth ?: PHP_INT_MAX;
    }
    public function search($x) {
        $low = 0;
        $high = count($this->index) - 1;
        while ($low <= $high) {
            $mid = intdiv($low + $high, 2);
            if ($this->index[$mid] - $x < 0) { $low = $mid + 1; } else { $high = $mid - 1; }
        }
        return $low;
    }
    public function insert($index, $index_price, $delta) {
        array_splice($this->index, $index, 0, $index_price);
        array_splice($this->rows, $index, 0, [$delta]);
    }
    public function remove($index) {
        array_splice($this->index, $index, 1);
        array_splice($this->rows, $index, 1);
    }
    public function find($id, $index_price) {
        $index = $this->search($index_price);
        while ($index < count($this->rows) && $this->rows[$index][2] != $id) { $index++; }
        return $index;
    }
    public function storeArray($delta) {
        $this->kind === 'indexed' ? $this->storeById($delta) : $this->storeByPrice($delta);
    }
    public function storeByPrice($delta) {
        $counted = $this->kind === 'counted';
        $index_price = $this->negate ? -$delta[0] : $delta[0];
        $index = $this->search($index_price);
        $exists = $index < count($this->index) && $this->index[$index] === $index_price;
        if ($delta[1] && (!$counted || $delta[2])) {
            if ($exists) {
                $this->rows[$index][1] = $delta[1];
                if ($counted) { $this->rows[$index][2] = $delta[2]; }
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
        $index_price = ($delta[0] !== null && $this->negate) ? -$delta[0] : $delta[0];
        $known = array_key_exists($id, $this->hashmap);
        if ($delta[1]) {
            if ($known) {
                $old_price = $this->hashmap[$id];
                $index_price = $index_price ?: $old_price;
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
            while ($index < count($this->index) && $this->index[$index] == $index_price && $this->rows[$index][2] < $id) { $index++; }
            $this->insert($index, $index_price, $delta);
            $this->checkAligned();
        } elseif ($known) {
            $index = $this->find($id, $this->hashmap[$id]);
            if ($index < count($this->rows)) { $this->remove($index); }
            unset($this->hashmap[$id]);
            $this->checkAligned();
        }
    }
    public function limit() {
        $diff = count($this->rows) - $this->depth;
        if ($diff > 0) {
            if ($this->kind === 'indexed') {
                foreach (array_slice($this->rows, -$diff) as $row) { unset($this->hashmap[$row[2]]); }
            }
            array_splice($this->index, -$diff);
            array_splice($this->rows, -$diff);
        }
        $this->checkAligned();
    }
    public function checkAligned() {
        assert(count($this->index) === count($this->rows), 'reference index and rows desynced');
    }
}

function order_book_side_types() {
    return [
        [Asks::class, 'plain', false], [Bids::class, 'plain', true],
        [CountedAsks::class, 'counted', false], [CountedBids::class, 'counted', true],
        [IndexedAsks::class, 'indexed', false], [IndexedBids::class, 'indexed', true],
    ];
}

function order_book_outcome($fn) {
    set_error_handler(function ($severity, $text) { throw new \ErrorException($text); });
    try {
        $fn();
        return null;
    } catch (\Throwable $e) {
        return get_class($e);
    } finally {
        restore_error_handler();
    }
}

// serialize() distinguishes 1 from 1.0 and 0.0 from -0.0
function order_book_compare($side, $reference, $message) {
    order_book_check(serialize($side->index) === serialize($reference->index), $message . ' - index');
    order_book_check(serialize($side->getArrayCopy()) === serialize($reference->rows), $message . ' - rows');
    if ($reference->kind === 'indexed') {
        order_book_check(serialize($side->hashmap) === serialize($reference->hashmap), $message . ' - hashmap');
    }
}

function order_book_ref($kind, $negate, $rows) {
    $ref = new ReferenceOrderBookSide($kind, $negate);
    foreach ($rows as $row) { $ref->storeArray($row); }
    return $ref;
}

function order_book_replay($deltas, $label, $depth = null) {
    foreach (order_book_side_types() as [$class, $kind, $negate]) {
        $side = new $class([], $depth);
        $ref = new ReferenceOrderBookSide($kind, $negate, $depth);
        foreach ($deltas as $i => $delta) {
            $msg = "$class $label step $i";
            $actual = order_book_outcome($delta === 'limit' ? (fn() => $side->limit()) : (fn() => $side->storeArray($delta)));
            $expected = order_book_outcome($delta === 'limit' ? (fn() => $ref->limit()) : (fn() => $ref->storeArray($delta)));
            order_book_check($actual === $expected, $msg . ' - threw ' . var_export($actual, true) . ' instead of ' . var_export($expected, true));
            order_book_compare($side, $ref, $msg);
        }
    }
}

function order_book_rows($prices) {
    return array_map(fn($p, $i) => [$p, $i + 1, 'id' . $i], array_values($prices), array_keys(array_values($prices)));
}

function test_php_order_book_snapshots() {
    $prices = array_map(fn($i) => 100 + $i * 0.5, range(0, 59));
    $dups = [];
    foreach ($prices as $p) { $dups[] = $p; $dups[] = $p; }
    $snapshots = [
        'ascending' => $prices, 'descending' => array_reverse($prices),
        'ascending duplicates' => $dups, 'descending duplicates' => array_reverse($dups),
        'one price' => [5.5, 5.5, 5.5], 'signs and zeros' => [-2, -1.5, -0.0, 0.0, 0, 1, 1.5],
        'integers and floats' => [1, 1.0, 1.5, 2, 2.0, 3.0, 3],
        'not a number' => [1, 2, NAN, 5, 3, 9, NAN, 12, 4],
        'infinities' => [-INF, -PHP_FLOAT_MAX, -1.5, 0.0, 1.5, PHP_FLOAT_MAX, INF, INF, -INF],
        'large int and float' => [PHP_INT_MIN, 9007199254740992, 9007199254740993, 9007199254740992.0, PHP_INT_MAX - 1, PHP_INT_MAX],
        'strings and floats' => ['1.5', 1.5, '2', 2, '10', '9', 9.5, '0010', 10.0],
    ];
    foreach ($snapshots as $label => $snapshot) {
        $rows = order_book_rows($snapshot);
        order_book_replay($rows, $label);
        $deltas = array_merge($rows, ['limit'], $rows, ['limit'], array_map(fn($r) => [$r[0], 0, $r[2]], $rows));
        order_book_replay($deltas, $label . ' trimmed', 3);
        foreach (order_book_side_types() as [$class, $kind, $negate]) {
            order_book_compare(new $class($rows), order_book_ref($kind, $negate, $rows), "$class $label constructor");
        }
    }
}

function test_php_order_book_malformed_prices() {
    foreach ([null, false, true, '', 'abc', [], [1, 2]] as $price) {
        $label = 'malformed ' . json_encode($price);
        $m = [$price, 7, 'bad'];
        order_book_replay([$m], $label . ' alone');
        order_book_replay([$m, [1.5, 1, 'e'], [5, 1, 'a'], [6, 1, 'b'], [4, 1, 'c']], $label . ' first');
        order_book_replay([[5, 1, 'a'], [6, 1, 'b'], $m, [7, 1, 'c'], [4, 1, 'd'], [5, 0, 'a'], 'limit'], $label . ' last', 2);
        order_book_replay([[-6, 1, 'a'], [-5, 1, 'b'], $m, [-4, 1, 'c'], [1, 1, 'd']], $label . ' above negatives');
        order_book_replay([[5, 1, 'a'], [$price, 2, 'a'], [$price, 0, 'a']], $label . ' known id');
    }
    order_book_replay([[NAN, 7, 'a']], 'not a number alone');
    order_book_replay([[5, 1, 'a'], [6], [6, 1], [7, 1, 'c']], 'short rows');
    order_book_replay([[5, null, 'a'], [6, '0', 'b'], [6, '1', 'b'], [6, '', 'b']], 'malformed sizes');
}

function test_php_order_book_random_deltas() {
    mt_srand(29862);
    $sizes = [0, 0, 1, 2.5, '3'];
    for ($seq = 0; $seq < 40; $seq++) {
        $mixed = $seq % 2 === 1;
        $deltas = [];
        for ($i = 0; $i < 60; $i++) {
            $price = mt_rand(-5, 25);
            $form = $mixed ? mt_rand(0, 2) : 0;
            $price = $form === 1 ? $price / 2 : ($form === 2 ? (string) $price : $price);
            $deltas[] = [$price, $sizes[mt_rand(0, 4)], (string) mt_rand(0, 30)];
            if (mt_rand(0, 9) === 0) { $deltas[] = 'limit'; }
        }
        order_book_replay($deltas, 'random sequence ' . $seq, mt_rand(0, 12));
    }
}

function test_php_order_book_appends_do_not_alias() {
    $rows = order_book_rows([1, 2, 3]);
    foreach (order_book_side_types() as [$class, $kind, $negate]) {
        $side = new $class($rows);
        $others = [$side->getArrayCopy(), $side->copy(), clone $side];
        $index = $side->index;
        $before = json_encode($others);
        $side->storeArray([$negate ? 0.5 : 9, 1, 'new']);
        order_book_check(count($side) === 4, $class . ' must hold the appended row');
        order_book_check(count($index) === 3, $class . ' append must not reach an index copied earlier');
        order_book_check(json_encode($others) === $before, $class . ' append must not reach earlier copies');
    }
}

function test_php_order_book_reset() {
    $books = ['plain' => new OrderBook([], 4), 'counted' => new CountedOrderBook([], 4), 'indexed' => new IndexedOrderBook([], 4)];
    $asks = order_book_rows([11, 12, 13, 14, 15, 16]);
    $bids = order_book_rows([10, 9, 8, 7, 6, 5]);
    foreach ($books as $kind => $book) {
        for ($round = 0; $round < 3; $round++) {
            $book->reset(['asks' => $asks, 'bids' => $bids, 'symbol' => null, 'nonce' => $round, 'timestamp' => null]);
            $book->limit();
            order_book_check($book['asks']->getArrayCopy() === array_slice($asks, 0, 4), "$kind asks after reset $round");
            order_book_check($book['bids']->getArrayCopy() === array_slice($bids, 0, 4), "$kind bids after reset $round");
            order_book_check($book['asks']->index === [11, 12, 13, 14], "$kind asks index after reset $round");
            order_book_check($book['bids']->index === [-10, -9, -8, -7], "$kind bids index after reset $round");
        }
    }
    $indexed = new IndexedOrderBook([], 4);
    $indexed->reset([
        'asks' => [[101, 1, 'a1'], [102, 1, 'a2'], [103, 1, 'a3'], [104, 1, 'a4'], [105, 1, 'a5']],
        'bids' => [[100, 1, 'b1'], [99, 1, 'b2'], [98, 1, 'b3'], [97, 1, 'b4'], [96, 1, 'b5']],
        'symbol' => 'BTC/USDT', 'nonce' => 1, 'timestamp' => 1000,
    ]);
    $indexed->limit();
    order_book_check(count($indexed['asks']->hashmap) === 4 && count($indexed['bids']->hashmap) === 4, 'indexed hashmap trimmed on limit');
    $indexed->reset([
        'asks' => [[103, 5, 'a1'], [106, 2, 'a6']],
        'bids' => [[99, 5, 'b1'], [95, 2, 'b6']],
        'symbol' => 'BTC/USDT', 'nonce' => 2, 'timestamp' => 2000,
    ]);
    foreach ([[102, 0, 'a2'], [107, 3, 'a2'], [103, 0, 'a1']] as $d) { $indexed['asks']->storeArray($d); }
    foreach ([[98, 0, 'b2'], [94, 3, 'b2'], [99, 0, 'b1']] as $d) { $indexed['bids']->storeArray($d); }
    order_book_check($indexed['asks']->getArrayCopy() === [[106, 2, 'a6'], [107, 3, 'a2']], 'indexed asks after reset deltas');
    order_book_check($indexed['asks']->hashmap === ['a6' => 106, 'a2' => 107], 'indexed asks hashmap after reset deltas');
    order_book_check($indexed['bids']->getArrayCopy() === [[95, 2, 'b6'], [94, 3, 'b2']], 'indexed bids after reset deltas');
    order_book_check($indexed['bids']->hashmap === ['b6' => -95, 'b2' => -94], 'indexed bids hashmap after reset deltas');
    $indexed->reset([]);
    order_book_check(count($indexed['asks']) === 0 && $indexed['asks']->hashmap === [], 'indexed empty reset asks');
    order_book_check(count($indexed['bids']) === 0 && $indexed['bids']->hashmap === [], 'indexed empty reset bids');
}

function test_php_order_book_bulk_load() {
    $cases = [
        'trailing zero' => [[10.0, 1, 'a'], [11.0, 2, 'b'], [12.0, 3, 'c'], [12.0, 0, 'c']],
        'trailing dup id' => [[10.0, 1, 'a'], [11.0, 2, 'b'], [12.0, 9, 'a']],
        'int and string id' => [[10.0, 1, 123], [11.0, 2, '123']],
        'nontransitive ids' => [[100, 1, '2'], [100, 1, '10'], [100, 1, '10a']],
        'non-list keys' => [5 => [10.0, 1, 'a'], 9 => [11.0, 2, 'b']],
        'nan mid snapshot' => [[1, 1, 'a'], [NAN, 1, 'b'], [0.5, 1, 'c'], [5, 1, 'd']],
        'mixed int float' => [[1, 10, 'a'], [1.0, 20, 'b']],
    ];
    foreach ($cases as $label => $rows) {
        foreach (order_book_side_types() as [$class, $kind, $negate]) {
            $ref = order_book_ref($kind, $negate, $rows);
            $side = new $class($rows);
            order_book_compare($side, $ref, "$class bulk $label");
            order_book_compare($side->copy(), order_book_ref($kind, $negate, $ref->rows), "$class copy $label");
        }
    }
    $grows = [[10.0, 1, 'a'], [20.0, 2, 'b'], [30.0, 3, 'c']];
    foreach (order_book_side_types() as [$class, $kind, $negate]) {
        $gen = (function () use ($grows) { foreach ($grows as $r) { yield $r; } })();
        order_book_compare(new $class($gen), order_book_ref($kind, $negate, $grows), "$class generator");
    }
    $bad = [[10.0, 1], [11.0, 2], [12.0]];
    $side = new Asks();
    $ref = new ReferenceOrderBookSide('plain', false);
    $actual = order_book_outcome(fn() => $side->storeArrays($bad));
    $expected = order_book_outcome(function () use ($ref, $bad) { foreach ($bad as $d) { $ref->storeArray($d); } });
    order_book_check($actual === $expected && $actual === 'ErrorException', 'partial bulk exception class');
    order_book_compare($side, $ref, 'partial bulk state before exception');
    $input = [[10.0, 1.0], [20.0, 2.0]];
    $isolated = new Asks($input);
    $input[0][1] = 999.0;
    $input[] = [30.0, 3.0];
    order_book_check(count($isolated) === 2 && $isolated[0][1] === 1.0, 'bulk input array isolation');
    $sub = new class([[10.0, 1], [20.0, 2]]) extends Asks {
        public $calls = 0;
        public function storeArray($delta) { $this->calls++; parent::storeArray($delta); }
    };
    order_book_check($sub->calls === 2 && count($sub) === 2, 'custom subclass storeArray invoked');
}

function test_php_order_book_unset_tail_keys() {
    foreach (['pop', 'unset'] as $mode) {
        $side = new Asks([[1, 1], [2, 1], [3, 1]]);
        unset($side[2]);
        if ($mode === 'pop') { array_pop($side->index); } else { unset($side->index[2]); }
        $side->storeArray([4, 1]);
        order_book_check(array_keys($side->getArrayCopy()) === [0, 1, 2], "tail unset row keys ($mode)");
        order_book_check(array_keys($side->index) === [0, 1, 2], "tail unset index keys ($mode)");
    }
}

function test_php_order_book_side_clear() {
    foreach (order_book_side_types() as [$class, $kind, $negate]) {
        $rows = [];
        for ($i = 0; $i < 5; $i++) {
            $p = $negate ? (100 - $i) : (101 + $i);
            $rows[] = $kind === 'plain' ? [$p, $i + 1] : [$p, $i + 1, $kind === 'counted' ? $i + 1 : 'id' . $i];
        }
        $side = new $class($rows);
        $side->clear();
        order_book_check(count($side) === 0, $class . ' clear rows');
        order_book_check($side->index === [], $class . ' clear index');
        if ($kind === 'indexed') {
            order_book_check($side->hashmap === [], $class . ' clear hashmap');
            $side->storeArray([$rows[0][0], 0, 'id0']);
            order_book_check(count($side) === 0 && $side->index === [] && $side->hashmap === [], $class . ' delete cleared id');
            $side->storeArray([$rows[0][0], 9, 'id0']);
            order_book_check(count($side) === 1 && $side->hashmap === ['id0' => $negate ? -$rows[0][0] : $rows[0][0]], $class . ' reuse cleared id');
            $side->clear();
        }
        $side->clear();
        order_book_check(count($side) === 0 && $side->index === [], $class . ' clear idempotent');
        $side->storeArray($rows[1]);
        $side->storeArray($rows[0]);
        order_book_compare($side, order_book_ref($kind, $negate, [$rows[1], $rows[0]]), $class . ' storeArray after clear');
        $side->clear();
        $side->storeArrays($rows);
        order_book_compare($side, order_book_ref($kind, $negate, $rows), $class . ' storeArrays after clear');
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
