import os
import sys

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

import ccxt  # noqa: F402

# Wrong-typed string option passes through in python; wrong bool throws.
def test_option_types():
    exchange = ccxt.Exchange({'id': 'sampleexchange', 'options': {'fetchX': {'wrongBool': 'yes', 'wrongString': 5}}})
    try:
        exchange.handle_option_bool_and_params({}, 'fetchX', 'wrongBool', False)
        assert False, 'a non-boolean option should have thrown'
    except ccxt.BadRequest as e:
        assert 'fetchX() option wrongBool must be a boolean' in str(e)
    value, params = exchange.handle_option_string_and_params({}, 'fetchX', 'wrongString', 'x')
    assert value == 5 and isinstance(value, int)
    value, params = exchange.handle_margin_mode_and_params('fetchX', {'marginMode': False})
    assert value is False and 'marginMode' not in params
