import os
import sys

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

from ccxt.base.precise import Precise  # noqa: E402

# Pins instance-level Precise contracts: reduce() return/in-place fields and scientific notation fields.
def test_precise_instance():
    for raw in ('40291.61', '10.00', '0'):
        inst = Precise(raw)
        assert inst.reduce() is inst
    reducing = Precise('10.00').reduce()
    assert str(reducing) == '10' and reducing.integer == 1 and reducing.decimals == -1
    sci = Precise('1.23e-6')
    assert sci.integer == 123 and sci.decimals == 8
