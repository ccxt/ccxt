# -*- coding: utf-8 -*-
import os
import sys

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

from ccxt.test.base.language_specific.test_close_session_leak import test_close_session_leak
from ccxt.test.base.language_specific.test_precise_instance import test_precise_instance
from ccxt.test.base.language_specific.test_sort_by_fallback import test_sort_by_fallback, test_sort_by_2_fallback
from ccxt.test.base.language_specific.test_extend_slow_path import test_extend_slow_path

async def test_language_specific():
    test_precise_instance()
    test_sort_by_fallback()
    test_sort_by_2_fallback()
    test_extend_slow_path()
    await test_close_session_leak()
