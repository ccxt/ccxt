import os
import sys

root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
sys.path.append(root)

# ----------------------------------------------------------------------------
# hand-written python-only test (not transpiled) - random_bytes(length) must
# return a hex string of exactly 2 * length characters, like ts and php, even
# when the random value has leading zero bytes (which getrandbits drops).

import random  # noqa: E402

import ccxt  # noqa: E402


def test_random_bytes():
    exchange = ccxt.Exchange()
    original = random.getrandbits
    try:
        for bits_value in [0, 1, 0x00ff, 0x0abc]:
            random.getrandbits = lambda k, v=bits_value: v & ((1 << k) - 1)
            for length in [1, 2, 12, 16, 32]:
                result = exchange.random_bytes(length)
                assert len(result) == length * 2, 'random_bytes(' + str(length) + ') returned ' + str(len(result)) + ' chars for getrandbits=' + str(bits_value)
                bytes.fromhex(result)
    finally:
        random.getrandbits = original
    for length in [1, 16, 32]:
        result = exchange.random_bytes(length)
        assert len(result) == length * 2
        bytes.fromhex(result)
