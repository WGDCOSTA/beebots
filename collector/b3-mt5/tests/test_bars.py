import unittest

from b3_reader.bars import closed_bars

from .util import ms

TZ = "America/Sao_Paulo"
NOON = ms("2026-12-28T12:00:00Z")


def rate(server_iso, **x):
    return {"time": ms(server_iso) // 1000, "open": 10.0, "high": 12.0, "low": 9.0, "close": 11.0, "tick_volume": 7, "spread": 1, "real_volume": 300, **x}


class BarsTest(unittest.TestCase):
    def test_drops_the_forming_minute(self):
        r = [rate("2026-12-28T09:00:00Z")]
        self.assertEqual(closed_bars(r, NOON + 60_999, TZ), [])
        self.assertEqual(closed_bars(r, NOON + 61_000, TZ), [{"ts": NOON, "o": 10.0, "h": 12.0, "l": 9.0, "c": 11.0, "vol": 300.0, "trades": 7}])

    def test_no_data_is_an_empty_list(self):
        self.assertEqual(closed_bars(None, NOON, TZ), [])
