<?php

namespace ccxt\pro;

class ArrayCacheBySymbolBySide extends ArrayCache {
    public $hashmap;
    private $index;
    private $entries;
    private $next_slot;
    private $tail_slot;
    private $deque_dirty;
    private $deque_mutated;

    // $max_size is accepted for constructor compatibility; positions are never evicted.
    public function __construct($max_size = null) {
        parent::__construct($max_size);
        $this->nested_new_updates_by_symbol = true;
        $this->hashmap = array();
        $this->index = array();
        $this->entries = array();
        $this->next_slot = 0;
        $this->tail_slot = -1;
        $this->deque_dirty = false;
        $this->deque_mutated = false;
    }

    public function &__get($name) {
        if ($name === 'deque') {
            $this->deque_dirty = false;
            $this->deque = array_values($this->entries);
            return $this->deque;
        }
        trigger_error('Undefined property: ' . static::class . '::$' . $name, E_USER_WARNING);
        $null = null;
        return $null;
    }

    public function __isset($name): bool {
        return $name === 'deque';
    }

    public function __set($name, $value): void {
        if ($name === 'deque') {
            $this->deque = $value;
            if ($this->deque_dirty) {
                $this->deque_dirty = false;
                $this->deque_mutated = true;
            }
            return;
        }
        $this->$name = $value;
    }

    public function count() : int {
        return $this->deque_dirty ? count($this->entries) : count($this->deque);
    }

    public function offsetSet($index, $newval) : void {
        if ($this->deque_dirty) {
            $this->deque_dirty = false;
            $this->deque = array_values($this->entries);
        }
        parent::offsetSet($index, $newval);
        $this->deque_mutated = true;
    }

    public function offsetUnset($index) : void {
        if ($this->deque_dirty) {
            $this->deque_dirty = false;
            $this->deque = array_values($this->entries);
        }
        parent::offsetUnset($index);
        $this->deque_mutated = true;
    }

    private function move_mutated_deque(int $old_slot, int $new_slot, &$item): void {
        $ordinal = array_search($old_slot, array_keys($this->entries), true);
        unset($this->entries[$old_slot]);
        $this->entries[$new_slot] = &$item;
        $this->tail_slot = $new_slot;
        if ($ordinal !== false) {
            array_splice($this->deque, $ordinal, 1);
        }
        $this->deque[] = &$item;
    }

    public function append($item) {
        $raw_symbol = $item['symbol'];
        $symbol = is_string($raw_symbol) ? $raw_symbol : $this->as_string($raw_symbol);
        $raw_side = $item['side'];
        $side = is_string($raw_side) ? $raw_side : $this->as_string($raw_side);
        if (!$this->deque_dirty && !$this->deque_mutated && (count($this->deque) !== count($this->entries) || !array_is_list($this->deque))) {
            $this->deque_mutated = true;
        }
        if (isset($this->hashmap[$symbol][$side])) {
            $prev_ref = &$this->hashmap[$symbol][$side];
            // Field-wise merge preserves unmentioned fields and shared references.
            foreach ($item as $prop => $value) {
                $prev_ref[$prop] = $value;
            }
            if (isset($this->index[$symbol][$side])) {
                $slot_entry = $this->index[$symbol][$side];
                if ($this->deque_mutated || $slot_entry !== $this->tail_slot) {
                    $new_slot = $this->next_slot++;
                    if (is_int($slot_entry)) {
                        $old_slot = $slot_entry;
                        $this->index[$symbol][$side] = $new_slot;
                    } else {
                        // Preserve first-match removal when duplicate tokens exist.
                        $old_slot = array_shift($slot_entry);
                        $slot_entry[] = $new_slot;
                        $this->index[$symbol][$side] = $slot_entry;
                    }
                    if ($this->deque_mutated) {
                        $this->move_mutated_deque($old_slot, $new_slot, $prev_ref);
                    } else {
                        if (!$this->deque_dirty) {
                            unset($this->deque);
                            $this->deque_dirty = true;
                        }
                        unset($this->entries[$old_slot]);
                        $this->entries[$new_slot] = &$prev_ref;
                        $this->tail_slot = $new_slot;
                    }
                }
            } else {
                // Index miss appends without splicing an unrelated row.
                $new_slot = $this->next_slot++;
                if (!$this->deque_mutated && !$this->deque_dirty) {
                    unset($this->deque);
                    $this->deque_dirty = true;
                }
                $this->entries[$new_slot] = &$prev_ref;
                $this->tail_slot = $new_slot;
                $this->index[$symbol][$side] = $new_slot;
                if ($this->deque_mutated) {
                    $this->deque[] = &$prev_ref;
                }
            }
        } else {
            $this->hashmap[$symbol][$side] = &$item;
            if (!$this->deque_mutated && !$this->deque_dirty) {
                unset($this->deque);
                $this->deque_dirty = true;
            }
            $new_slot = $this->next_slot++;
            $this->entries[$new_slot] = &$item;
            $this->tail_slot = $new_slot;
            if (isset($this->index[$symbol][$side])) {
                $existing = $this->index[$symbol][$side];
                if (is_int($existing)) {
                    $this->index[$symbol][$side] = array($existing, $new_slot);
                } else {
                    $existing[] = $new_slot;
                    $this->index[$symbol][$side] = $existing;
                }
            } else {
                $this->index[$symbol][$side] = $new_slot;
            }
            if ($this->deque_mutated) {
                $this->deque[] = &$item;
            }
        }
        // Track distinct sides per symbol and globally for independent getLimit() scopes.
        if ($this->clear_all_updates) {
            $this->clear_all_updates = false;
            $this->seen_updates_all = array($symbol => array($side => true));
            $this->all_new_updates = 1;
        } elseif (!isset($this->seen_updates_all[$symbol][$side])) {
            $this->seen_updates_all[$symbol][$side] = true;
            $this->all_new_updates = ($this->all_new_updates ?? 0) + 1;
        }
        if (!empty($this->clear_updates_by_symbol[$symbol])) {
            $this->clear_updates_by_symbol[$symbol] = false;
            $this->seen_updates_by_symbol[$symbol] = array($side => true);
            $this->new_updates_by_symbol[$symbol] = 1;
        } elseif (!isset($this->seen_updates_by_symbol[$symbol][$side])) {
            $this->seen_updates_by_symbol[$symbol][$side] = true;
            $this->new_updates_by_symbol[$symbol] = count($this->seen_updates_by_symbol[$symbol]);
        }
    }

    public function clear() {
        $this->deque_dirty = false;
        $this->deque_mutated = false;
        $this->deque = array();
        parent::clear();
        $this->index = array();
        $this->entries = array();
        $this->next_slot = 0;
        $this->tail_slot = -1;
    }
}
