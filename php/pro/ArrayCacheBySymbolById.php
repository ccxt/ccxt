<?php

namespace ccxt\pro;

class ArrayCacheBySymbolById extends ArrayCache {
    public $hashmap;
    public $key_field;
    private $index;
    private $entries;
    private $next_slot;
    private $head_slot;
    private $tail_slot;
    private $deque_dirty;
    private $deque_mutated;

    public function __construct($max_size = null) {
        parent::__construct($max_size);
        $this->nested_new_updates_by_symbol = true;
        $this->key_field = 'symbol'; // first nesting level (overridden by ArrayCacheByOutcomeById)
        $this->hashmap = array();
        $this->index = array();
        $this->entries = array();
        $this->next_slot = 0;
        $this->head_slot = 0;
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

    private function drop_index_slot(string $key, string $id, int $slot): void {
        if (!isset($this->index[$key][$id])) {
            return;
        }
        $entry = $this->index[$key][$id];
        if ($entry === $slot) {
            unset($this->index[$key][$id]);
            if (empty($this->index[$key])) {
                unset($this->index[$key]);
            }
            return;
        }
        if (is_array($entry)) {
            $pos = array_search($slot, $entry, true);
            if ($pos !== false) {
                array_splice($entry, $pos, 1);
                if (count($entry) === 1) {
                    $this->index[$key][$id] = $entry[0];
                } elseif (empty($entry)) {
                    unset($this->index[$key][$id]);
                    if (empty($this->index[$key])) {
                        unset($this->index[$key]);
                    }
                } else {
                    $this->index[$key][$id] = $entry;
                }
            }
        }
    }

    public function append($item) {
        $raw_key = $item[$this->key_field];
        $key = is_string($raw_key) ? $raw_key : $this->as_string($raw_key);
        $raw_id = $item['id'];
        $id = is_string($raw_id) ? $raw_id : $this->as_string($raw_id);
        if (!$this->deque_dirty && !$this->deque_mutated && (count($this->deque) !== count($this->entries) || !array_is_list($this->deque))) {
            $this->deque_mutated = true;
        }
        if (isset($this->hashmap[$key][$id])) {
            $prev_ref = &$this->hashmap[$key][$id];
            // Field-wise merge preserves unmentioned fields and shared references.
            foreach ($item as $prop => $value) {
                $prev_ref[$prop] = $value;
            }
            if (isset($this->index[$key][$id])) {
                $slot_entry = $this->index[$key][$id];
                if ($this->deque_mutated || $slot_entry !== $this->tail_slot) {
                    $new_slot = $this->next_slot++;
                    if (is_int($slot_entry)) {
                        $old_slot = $slot_entry;
                        $this->index[$key][$id] = $new_slot;
                    } else {
                        // Preserve first-match removal when duplicate tokens exist.
                        $old_slot = array_shift($slot_entry);
                        $slot_entry[] = $new_slot;
                        $this->index[$key][$id] = $slot_entry;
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
                $this->index[$key][$id] = $new_slot;
                if ($this->deque_mutated) {
                    $this->deque[] = &$prev_ref;
                }
            }
        } else {
            $this->hashmap[$key][$id] = &$item;
            if ($this->max_size && (($this->deque_mutated ? count($this->deque) : count($this->entries)) === $this->max_size)) {
                // Monotonic slot keys ensure $head_slot <= oldest live key.
                if (isset($this->entries[$this->head_slot])) {
                    $first_slot = $this->head_slot++;
                } else {
                    $first_slot = array_key_first($this->entries);
                    if ($first_slot !== null) {
                        $this->head_slot = $first_slot + 1;
                    }
                }
                if ($this->deque_mutated) {
                    $delete_item = array_shift($this->deque);
                    if ($first_slot !== null) {
                        $evicted_entry = $this->entries[$first_slot];
                        unset($this->entries[$first_slot]);
                        $evicted_key = $evicted_entry[$this->key_field];
                        $evicted_id = $evicted_entry['id'];
                        $this->drop_index_slot(
                            is_string($evicted_key) ? $evicted_key : $this->as_string($evicted_key),
                            is_string($evicted_id) ? $evicted_id : $this->as_string($evicted_id),
                            $first_slot
                        );
                    }
                } else {
                    if (!$this->deque_dirty) {
                        unset($this->deque);
                        $this->deque_dirty = true;
                    }
                    $delete_item = $this->entries[$first_slot];
                    unset($this->entries[$first_slot]);
                }
                $raw_del_key = $delete_item[$this->key_field];
                $delete_key = is_string($raw_del_key) ? $raw_del_key : $this->as_string($raw_del_key);
                $raw_del_id = $delete_item['id'];
                $delete_id = is_string($raw_del_id) ? $raw_del_id : $this->as_string($raw_del_id);
                unset($this->hashmap[$delete_key][$delete_id]);
                if (empty($this->hashmap[$delete_key])) {
                    unset($this->hashmap[$delete_key]);
                }
                if (!$this->deque_mutated && isset($this->index[$delete_key][$delete_id])) {
                    if ($this->index[$delete_key][$delete_id] === $first_slot) {
                        unset($this->index[$delete_key][$delete_id]);
                        if (empty($this->index[$delete_key])) {
                            unset($this->index[$delete_key]);
                        }
                    } else {
                        $this->drop_index_slot($delete_key, $delete_id, $first_slot);
                    }
                }
                if (isset($this->seen_updates_by_symbol[$delete_key][$delete_id])) {
                    unset($this->seen_updates_by_symbol[$delete_key][$delete_id]);
                    $this->new_updates_by_symbol[$delete_key]--;
                    if (empty($this->seen_updates_by_symbol[$delete_key])) {
                        unset($this->seen_updates_by_symbol[$delete_key]);
                    }
                }
                if (isset($this->seen_updates_all[$delete_key][$delete_id])) {
                    unset($this->seen_updates_all[$delete_key][$delete_id]);
                    $this->all_new_updates--;
                    if (empty($this->seen_updates_all[$delete_key])) {
                        unset($this->seen_updates_all[$delete_key]);
                    }
                }
            }
            if (!$this->deque_mutated && !$this->deque_dirty) {
                unset($this->deque);
                $this->deque_dirty = true;
            }
            $new_slot = $this->next_slot++;
            $this->entries[$new_slot] = &$item;
            $this->tail_slot = $new_slot;
            if (isset($this->index[$key][$id])) {
                $existing = $this->index[$key][$id];
                if (is_int($existing)) {
                    $this->index[$key][$id] = array($existing, $new_slot);
                } else {
                    $existing[] = $new_slot;
                    $this->index[$key][$id] = $existing;
                }
            } else {
                $this->index[$key][$id] = $new_slot;
            }
            if ($this->deque_mutated) {
                $this->deque[] = &$item;
            }
        }
        // Track distinct ids per symbol and globally for independent getLimit() scopes.
        if ($this->clear_all_updates) {
            $this->clear_all_updates = false;
            $this->seen_updates_all = array($key => array($id => true));
            $this->all_new_updates = 1;
        } elseif (!isset($this->seen_updates_all[$key][$id])) {
            $this->seen_updates_all[$key][$id] = true;
            $this->all_new_updates = ($this->all_new_updates ?? 0) + 1;
        }
        if (!empty($this->clear_updates_by_symbol[$key])) {
            $this->clear_updates_by_symbol[$key] = false;
            $this->seen_updates_by_symbol[$key] = array($id => true);
            $this->new_updates_by_symbol[$key] = 1;
        } elseif (!isset($this->seen_updates_by_symbol[$key][$id])) {
            $this->seen_updates_by_symbol[$key][$id] = true;
            $this->new_updates_by_symbol[$key] = count($this->seen_updates_by_symbol[$key]);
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
        $this->head_slot = 0;
        $this->tail_slot = -1;
    }
}
