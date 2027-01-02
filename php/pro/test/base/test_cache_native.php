<?php
namespace ccxt\pro;

// Hand-written PHP-only regression tests for ArrayCache variants.
include_once __DIR__ . '/../../../../ccxt.php';

$GLOBALS['cache_php_checks'] = 0;

// Plain conditional (not assert()) so checks run even with zend.assertions=-1.
function check($condition, $message) {
    $GLOBALS['cache_php_checks']++;
    if (!$condition) {
        throw new \Exception('php ArrayCache regression FAILED: ' . $message);
    }
}

function without_diagnostics($fn, $message) {
    set_error_handler(function ($severity, $text) use ($message) {
        restore_error_handler();
        throw new \Exception('php ArrayCache regression FAILED: ' . $message . ' — php emitted: ' . $text);
    });
    try {
        return $fn();
    } finally {
        restore_error_handler();
    }
}

function cache_append_all($cache, $items) {
    foreach ($items as $item) {
        $cache->append($item);
    }
    return $cache;
}

function cache_keyed_variants($limit = null) {
    return [
        [new ArrayCacheBySymbolById($limit), 'symbol', 'id'],
        [new ArrayCacheByOutcomeById($limit), 'outcome', 'id'],
        [new ArrayCacheBySymbolBySide(), 'symbol', 'side'],
    ];
}

function test_php_field_wise_merge() {
    $cache = cache_append_all(new ArrayCacheBySymbolById(), [
        ['id' => '1', 'symbol' => 'BTC/USDT', 'status' => 'open', 'amount' => 5.0, 'fee' => ['cost' => 0.1, 'currency' => 'USDT']],
        ['id' => '1', 'symbol' => 'BTC/USDT', 'status' => 'closed'],
    ]);
    $order = $cache[0];
    check(count($cache) === 1, 'ById merge must update in place, not add a row');
    check($order['status'] === 'closed', 'ById merge must apply the new status');
    check($order['amount'] === 5.0, 'ById merge must preserve amount the update omitted');
    check(($order['fee']['cost'] ?? null) === 0.1, 'ById merge must preserve fee the update omitted');
    check(($order['fee']['currency'] ?? null) === 'USDT', 'ById merge must preserve nested fee fields');

    $positions = cache_append_all(new ArrayCacheBySymbolBySide(), [
        ['symbol' => 'BTC/USDT', 'side' => 'long', 'contracts' => 3, 'entryPrice' => 100.0, 'leverage' => 10],
        ['symbol' => 'BTC/USDT', 'side' => 'long', 'contracts' => 4],
    ]);
    check(count($positions) === 1, 'BySide merge must update in place, not add a row');
    check($positions[0]['contracts'] === 4, 'BySide merge must apply the new contracts');
    check($positions[0]['entryPrice'] === 100.0, 'BySide merge must preserve entryPrice the delta omitted');
    check($positions[0]['leverage'] === 10, 'BySide merge must preserve leverage the delta omitted');

    $ohlcv = cache_append_all(new ArrayCacheByTimestamp(), [[1000, 1.0, 2.0, 0.5, 1.5, 100.0], [1000, 1.0, 3.0]]);
    check(count($ohlcv) === 1, 'ByTimestamp merge must update in place');
    check($ohlcv[0][2] === 3.0, 'ByTimestamp merge must apply the new high');
    check(count($ohlcv[0]) === 3, 'ByTimestamp merge must not leave a stale tail behind');
}

function test_php_two_field_match() {
    $cache = cache_append_all(new ArrayCacheBySymbolById(), [['symbol' => 'BTC/USDT1', 'id' => '2', 'tag' => 'first'], ['symbol' => 'BTC/USDT', 'id' => '12', 'tag' => 'second']]);
    check(count($cache) === 2, 'colliding (symbol, id) concatenations must stay two rows');
    $cache->append(['symbol' => 'BTC/USDT', 'id' => '12', 'tag' => 'second-updated']);
    check(count($cache) === 2, 'updating the second row must not drop the first');
    $tags = array_map(fn($r) => $r['symbol'] . '|' . $r['id'] . '|' . $r['tag'], iterator_to_array($cache));
    check($tags[0] === 'BTC/USDT1|2|first', 'ambiguous sibling row must survive untouched, got ' . $tags[0]);
    check($tags[1] === 'BTC/USDT|12|second-updated', 'updated row must move to back, got ' . $tags[1]);

    $pos = cache_append_all(new ArrayCacheBySymbolBySide(), [['symbol' => 'BTC/USDTlo', 'side' => 'ng', 'tag' => 'first'], ['symbol' => 'BTC/USDT', 'side' => 'long', 'tag' => 'second']]);
    check(count($pos) === 2, 'colliding (symbol, side) concatenations must stay two rows');
    $pos->append(['symbol' => 'BTC/USDT', 'side' => 'long', 'tag' => 'second-updated']);
    check(count($pos) === 2, 'updating the second position must not drop the first');
    check($pos[0]['tag'] === 'first', 'ambiguous sibling position must survive untouched');
    check($pos[1]['tag'] === 'second-updated', 'updated position must be the one that moved');

    $shared = cache_append_all(new ArrayCacheBySymbolById(), [['symbol' => 'BTC/USDT', 'id' => '1', 'status' => 'open'], ['symbol' => 'ETH/USDT', 'id' => '1', 'status' => 'open']]);
    check(count($shared) === 2, 'same id under two symbols must be two rows');
    $shared->append(['symbol' => 'ETH/USDT', 'id' => '1', 'status' => 'closed']);
    check(count($shared) === 2, 'updating one symbol must not evict the other');
    check($shared[0]['symbol'] === 'BTC/USDT' && $shared[0]['status'] === 'open', 'other symbol row untouched');
    check($shared[1]['symbol'] === 'ETH/USDT' && $shared[1]['status'] === 'closed', 'updated symbol row current');
}

function test_php_strict_index_search() {
    check(('1e1' == '10'), 'sanity: php compares two numeric strings numerically');
    check(('1e1' !== '10'), 'sanity: strict comparison keeps them distinct');
    $cache = cache_append_all(new ArrayCacheByOutcomeById(), [['outcome' => '1e', 'id' => '1', 'tag' => 'first'], ['outcome' => '1', 'id' => '0', 'tag' => 'second']]);
    check(count($cache) === 2, 'numeric-string keys must stay two rows');
    $cache->append(['outcome' => '1', 'id' => '0', 'tag' => 'second-updated']);
    check(count($cache) === 2, 'loose index match must not splice wrong row');
    check($cache[0]['tag'] === 'first', 'numerically-equal sibling row must survive');
    check($cache[1]['tag'] === 'second-updated', 'updated row must be the one that moved');
}

function test_php_index_miss_does_not_splice() {
    $cache = cache_append_all(new ArrayCacheBySymbolById(), [['symbol' => 'BTC/USDT', 'id' => '1', 'tag' => 'first'], ['symbol' => 'ETH/USDT', 'id' => '2', 'tag' => 'second']]);
    (new \ReflectionProperty(ArrayCacheBySymbolById::class, 'index'))->setValue($cache, []);
    $cache->append(['symbol' => 'ETH/USDT', 'id' => '2', 'tag' => 'second-updated']);
    check($cache[0]['tag'] === 'first', 'an index miss must not splice row 0 out of the deque');
    check($cache[0]['symbol'] === 'BTC/USDT', 'the surviving first row must still be the first symbol');
}

function test_php_clear_wipes_keyed_state() {
    $cache = cache_append_all(new ArrayCacheBySymbolById(), [['symbol' => 'BTC/USDT', 'id' => '1', 'tag' => 'a'], ['symbol' => 'BTC/USDT', 'id' => '2', 'tag' => 'b']]);
    check(count($cache) === 2, 'ById precondition: two rows before clear');
    $cache->clear();
    check(count($cache) === 0, 'ById clear() must empty the deque');
    $cache->append(['symbol' => 'BTC/USDT', 'id' => '1', 'tag' => 'a2']);
    check(count($cache) === 1, 'first re-appended row must reappear after clear()');
    $cache->append(['symbol' => 'BTC/USDT', 'id' => '2', 'tag' => 'b2']);
    check(count($cache) === 2, 'both re-appended rows must reappear after clear()');
    check($cache[0]['id'] === '1' && $cache[0]['tag'] === 'a2', 'row 1 intact after clear + re-append');
    check($cache[1]['id'] === '2' && $cache[1]['tag'] === 'b2', 'row 2 intact after clear + re-append');

    $ohlcv = cache_append_all(new ArrayCacheByTimestamp(), [[1000, 1.0], [2000, 2.0]]);
    $ohlcv->clear();
    check(count($ohlcv) === 0, 'ByTimestamp clear() must empty the deque');
    $ohlcv->append([1000, 9.0]);
    check(count($ohlcv) === 1, 're-appended timestamp must not be swallowed as duplicate');
    check($ohlcv[0][1] === 9.0, 're-appended candle must carry new value');
    check($ohlcv->new_updates === 1, 'ByTimestamp clear() must reset new-updates counter');

    $pos = cache_append_all(new ArrayCacheBySymbolBySide(), [['symbol' => 'BTC/USDT', 'side' => 'long', 'contracts' => 1], ['symbol' => 'ETH/USDT', 'side' => 'short', 'contracts' => 2]]);
    $pos->clear();
    check(count($pos) === 0, 'BySide clear() must empty the deque');
    cache_append_all($pos, [['symbol' => 'BTC/USDT', 'side' => 'long', 'contracts' => 3], ['symbol' => 'ETH/USDT', 'side' => 'short', 'contracts' => 4]]);
    check(count($pos) === 2, 'both positions must reappear after clear()');
    check($pos[0]['contracts'] === 3 && $pos[0]['symbol'] === 'BTC/USDT', 'position 1 intact after clear');
    check($pos[1]['contracts'] === 4 && $pos[1]['symbol'] === 'ETH/USDT', 'position 2 intact after clear');

    $plain = cache_append_all(new ArrayCache(), [['symbol' => 'BTC/USDT', 'data' => 1], ['symbol' => 'BTC/USDT', 'data' => 2]]);
    $plain->clear();
    check(count($plain) === 0, 'ArrayCache clear() must empty the deque');
    check($plain->get_limit('BTC/USDT', null) === null, 'ArrayCache clear() must forget per-symbol new updates');
    $plain->append(['symbol' => 'BTC/USDT', 'data' => 3]);
    check($plain->get_limit('BTC/USDT', null) === 1, 'after clear() the counter must restart at one');
}

function test_php_zero_max_size_is_unbounded() {
    $cases = [
        ['ById(0)', fn() => new ArrayCacheBySymbolById(0), [['symbol' => 'BTC/USDT', 'id' => '1'], ['symbol' => 'BTC/USDT', 'id' => '2']]],
        ['ByTimestamp(0)', fn() => new ArrayCacheByTimestamp(0), [[1000, 1.0], [2000, 2.0]]],
        ['ArrayCache(0)', fn() => new ArrayCache(0), [['symbol' => 'BTC/USDT', 'data' => 1], ['symbol' => 'BTC/USDT', 'data' => 2]]],
    ];
    foreach ($cases as [$label, $factory, $items]) {
        without_diagnostics(function () use ($label, $factory, $items) {
            check(count(cache_append_all($factory(), $items)) === 2, "$label must be unbounded");
        }, "$label must not shift an empty deque");
    }
    $bounded = cache_append_all(new ArrayCacheBySymbolById(2), [['symbol' => 'BTC/USDT', 'id' => '1'], ['symbol' => 'BTC/USDT', 'id' => '2'], ['symbol' => 'BTC/USDT', 'id' => '3']]);
    check(count($bounded) === 2, 'truthy max_size must still bound the cache');
    check($bounded[0]['id'] === '2' && $bounded[1]['id'] === '3', 'eviction must drop the oldest row');
}

function test_php_by_side_never_evicts() {
    $pos = cache_append_all(new ArrayCacheBySymbolBySide(2), [
        ['symbol' => 'BTC/USDT', 'side' => 'long', 'contracts' => 1],
        ['symbol' => 'ETH/USDT', 'side' => 'long', 'contracts' => 2],
        ['symbol' => 'XRP/USDT', 'side' => 'long', 'contracts' => 3],
    ]);
    check(count($pos) === 3, 'BySide must not evict positions, got ' . count($pos));
    check($pos[0]['symbol'] === 'BTC/USDT', 'oldest position must survive');
    check($pos[2]['symbol'] === 'XRP/USDT', 'newest position must be last');
}

function test_php_keys_are_string_cast() {
    without_diagnostics(function () {
        $cache = cache_append_all(new ArrayCacheBySymbolById(), [['symbol' => 'BTC/USDT', 'id' => 1.5, 'tag' => 'a'], ['symbol' => 'BTC/USDT', 'id' => 1.9, 'tag' => 'b']]);
        check(count($cache) === 2, 'float ids 1.5 and 1.9 must not collapse into one row');
        check($cache[0]['tag'] === 'a' && $cache[1]['tag'] === 'b', 'both float-id rows must be kept in order');
    }, 'float ids must not trigger implicit float-to-int key conversion');
    without_diagnostics(function () {
        $ohlcv = cache_append_all(new ArrayCacheByTimestamp(), [[1.5, 'a'], [1.9, 'b']]);
        check(count($ohlcv) === 2, 'float timestamps 1.5 and 1.9 must not collapse into one row');
    }, 'float timestamps must not trigger implicit float-to-int key conversion');
}

function test_php_get_limit_unknown_symbol() {
    without_diagnostics(function () {
        $cache = cache_append_all(new ArrayCache(10), [['symbol' => 'BTC/USDT', 'data' => 1]]);
        check($cache->get_limit('ETH/USDT', 5) === 5, 'unseen symbol must fall back to requested limit');
        check($cache->get_limit('ETH/USDT', null) === null, 'unseen symbol with no limit must return null');
    }, 'get_limit() on an unseen symbol must not warn');
}

function test_php_new_updates_by_symbol_is_always_an_int() {
    $caches = [
        'ById' => [new ArrayCacheBySymbolById(), ['symbol' => 'BTC/USDT', 'id' => '1']],
        'BySide' => [new ArrayCacheBySymbolBySide(), ['symbol' => 'BTC/USDT', 'side' => 'long']],
        'ByOutcome' => [new ArrayCacheByOutcomeById(), ['outcome' => 'YES', 'id' => '1']],
        'plain' => [new ArrayCache(), ['symbol' => 'BTC/USDT', 'data' => 1]],
    ];
    foreach ($caches as $name => [$cache, $item]) {
        $cache->append($item);
        $key = $item['symbol'] ?? $item['outcome'];
        check(is_int($cache->new_updates_by_symbol[$key]), "$name: new_updates_by_symbol must hold an int, got " . gettype($cache->new_updates_by_symbol[$key]));
        check($cache->get_limit($key, 10) === 1, "$name: get_limit() must return the int count");
    }
    $orders = cache_append_all(new ArrayCacheBySymbolById(), [
        ['symbol' => 'BTC/USDT', 'id' => '1', 'status' => 'open'], ['symbol' => 'BTC/USDT', 'id' => '2', 'status' => 'open'],
        ['symbol' => 'BTC/USDT', 'id' => '1', 'status' => 'closed'], ['symbol' => 'ETH/USDT', 'id' => '1', 'status' => 'open'],
    ]);
    check($orders->new_updates_by_symbol['BTC/USDT'] === 2, 'two distinct ids updated three times count as two');
    check(count($orders->seen_updates_by_symbol['BTC/USDT']) === 2, 'seen set holds two distinct ids');
    check($orders->all_new_updates === 3, 'all_new_updates counts distinct pairs, got ' . $orders->all_new_updates);
    check($orders->get_limit(null, null) === 3, 'symbol-less limit is running total');
    check($orders->get_limit('BTC/USDT', 1) === 1, 'smaller explicit limit wins');

    $pos = cache_append_all(new ArrayCacheBySymbolBySide(), [
        ['symbol' => 'BTC/USDT', 'side' => 'long', 'contracts' => 1], ['symbol' => 'BTC/USDT', 'side' => 'short', 'contracts' => 2], ['symbol' => 'BTC/USDT', 'side' => 'long', 'contracts' => 3],
    ]);
    check($pos->new_updates_by_symbol['BTC/USDT'] === 2, 'two distinct sides updated three times count as two');
    check($pos->get_limit('BTC/USDT', null) === 2, 'BySide get_limit() reports distinct side count');
}

function test_php_consume_resets_the_seen_set() {
    $cache = cache_append_all(new ArrayCacheBySymbolById(), [['symbol' => 'BTC/USDT', 'id' => '1'], ['symbol' => 'BTC/USDT', 'id' => '2']]);
    check($cache->get_limit('BTC/USDT', null) === 2, 'precondition: first batch is two ids');
    $cache->append(['symbol' => 'BTC/USDT', 'id' => '3']);
    check($cache->new_updates_by_symbol['BTC/USDT'] === 1, 'per-symbol reset restarts count at one');
    check(count($cache->seen_updates_by_symbol['BTC/USDT']) === 1, 'per-symbol reset empties seen set');
    check($cache->get_limit('BTC/USDT', null) === 1, 'only post-read row is new');

    $all = cache_append_all(new ArrayCacheBySymbolById(), [['symbol' => 'BTC/USDT', 'id' => '1'], ['symbol' => 'ETH/USDT', 'id' => '1']]);
    check($all->get_limit(null, null) === 2, 'precondition: two symbols, two new updates');
    $all->append(['symbol' => 'BTC/USDT', 'id' => '2']);
    check($all->all_new_updates === 1, 'deferred all-clear restarts running total');
    check(array_keys($all->new_updates_by_symbol) === ['BTC/USDT', 'ETH/USDT'], 'per-symbol counts survive global consume');
    check(array_keys($all->seen_updates_by_symbol) === ['BTC/USDT', 'ETH/USDT'], 'per-symbol seen sets survive global consume');
    check($all->new_updates_by_symbol['BTC/USDT'] === 2, 'symbol window keeps counting across global consume');
    check($all->get_limit('BTC/USDT', null) === 2, 'symbol consumer still sees both ids');

    $wiped = cache_append_all(new ArrayCacheBySymbolById(), [['symbol' => 'BTC/USDT', 'id' => '1']]);
    $wiped->clear();
    check($wiped->seen_updates_by_symbol === [], 'clear() wipes seen sets');
    check($wiped->new_updates_by_symbol === [], 'clear() wipes per-symbol counts');
    check($wiped->get_limit('BTC/USDT', 5) === 5, 'after clear() unseen symbol falls back to requested limit');
}

function test_php_repeated_tail_updates() {
    foreach (cache_keyed_variants(3) as [$cache, $first, $second]) {
        for ($i = 0; $i < 3; $i++) { $cache->append([$first => 'A', $second => strval($i), 'retained' => $i]); }
        $reference = &$cache[2];
        check($cache->getLimit('A', null) === 3, 'initial symbol count');
        check($cache->getLimit(null, null) === 3, 'initial global count');
        for ($i = 0; $i < 5; $i++) {
            $cache->append([$first => 'A', $second => '2', 'updated' => $i]);
            check(count($cache) === 3, 'tail update keeps size');
            check(array_column($cache->deque, $second) === ['0', '1', '2'], 'tail update keeps order');
            check($reference['updated'] === $i && $reference['retained'] === 2, 'tail update keeps references and unmentioned fields');
            check(array_keys($cache->deque) === [0, 1, 2], 'deque remains a list');
            check(iterator_to_array($cache) === $cache->deque, 'iteration agrees with indexed access');
            check(json_decode(json_encode($cache), true) === $cache->deque, 'JSON remains an array');
        }
        check($cache->getLimit('A', null) === 1, 'repeated tail counts once per symbol');
        check($cache->getLimit(null, null) === 1, 'repeated tail counts once globally');
        cache_append_all($cache, [[$first => 'A', $second => '1', 'updated' => 6], [$first => 'A', $second => '1', 'updated' => 7]]);
        check(array_column($cache->deque, $second) === ['0', '2', '1'], 'middle and tail paths agree');
        $cache->append([$first => 'B', $second => '3']);
        check(array_column($cache->deque, $second) === ($second === 'side' ? ['0', '2', '1', '3'] : ['2', '1', '3']), 'eviction keeps index aligned');
        $cache->clear();
        cache_append_all($cache, [[$first => 'A', $second => '1'], [$first => 'A', $second => '1', 'updated' => 8]]);
        check(count($cache) === 1 && $cache[0]['updated'] === 8, 'clear resets the tail index');
        unset($reference);
        $cache->append([$first => 'A', $second => '2']);
        $reference = &$cache[1];
        $cache[2] = [];
        unset($cache[2]);
        $cache->append([$first => 'A', $second => '2', 'updated' => 9]);
        check(array_keys($cache->deque) === [0, 1], 'tail update resets a stale append key');
        $cache->append([$first => 'A', $second => '3']);
        check(array_keys($cache->deque) === [0, 1, 2], 'new row follows the realigned tail');
        $reference['alias'] = true;
        check($cache[1]['alias'] === true && $cache->hashmap['A']['2']['alias'] === true, 'realignment preserves references');
        unset($reference);
        $cache->clear();
        for ($i = 0; $i < 3; $i++) { $cache->append([$first => 'A', $second => strval($i)]); }
        unset($cache[0]);
        $cache->append([$first => 'A', $second => '2']);
        check(array_keys($cache->deque) === [0, 1, 2], 'sparse deque is renumbered as before');
        check(array_column($cache->deque, $second) === ['1', '2', '2'], 'sparse deque retains existing splice semantics');
    }
}

function test_php_duplicate_tokens_preserve_first_match() {
    foreach (cache_keyed_variants() as [$cache, $first, $second]) {
        cache_append_all($cache, [[$first => 'A', $second => '1', 'generation' => 'original'], [$first => 'A', $second => '2']]);
        $original = &$cache[0];
        unset($cache->hashmap['A']['1']);
        cache_append_all($cache, [[$first => 'A', $second => '1', 'generation' => 'replacement'], [$first => 'A', $second => '1', 'updated' => true]]);
        check(array_column($cache->deque, $second) === ['2', '1', '1'], 'duplicate tokens remove first match');
        check(!isset($original['updated']), 'detached original is not updated');
        $cache[1]['alias'] = true;
        check($cache[2]['alias'] === true, 'duplicate rows retain shared references');
        unset($original);
    }
}

function test_ws_cache_php() {
    test_php_duplicate_tokens_preserve_first_match();
    test_php_repeated_tail_updates();
    test_php_field_wise_merge();
    test_php_two_field_match();
    test_php_strict_index_search();
    test_php_index_miss_does_not_splice();
    test_php_clear_wipes_keyed_state();
    test_php_zero_max_size_is_unbounded();
    test_php_by_side_never_evicts();
    test_php_keys_are_string_cast();
    test_php_get_limit_unknown_symbol();
    test_php_new_updates_by_symbol_is_always_an_int();
    test_php_consume_resets_the_seen_set();
    print('php ArrayCache regression probes passed: ' . $GLOBALS['cache_php_checks'] . " assertions\n");
}
