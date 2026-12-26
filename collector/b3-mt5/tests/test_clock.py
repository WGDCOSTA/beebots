import unittest

from b3_reader.clock import SkewMeter, server_to_utc_ms, utc_ms_to_server_s

from .util import ms


class ClockTest(unittest.TestCase):
    def test_server_clock_is_local_time(self):
        # MT5 reports 09:00 on the B3 clock as if it were 09:00 UTC; the real instant is 12:00 UTC.
        self.assertEqual(server_to_utc_ms(ms("2026-12-28T09:00:00Z")), ms("2026-12-28T12:00:00Z"))
        self.assertEqual(server_to_utc_ms(ms("2026-12-28T09:00:00Z") + 123), ms("2026-12-28T12:00:00Z") + 123)
        self.assertEqual(utc_ms_to_server_s(ms("2026-12-28T12:00:00Z")), ms("2026-12-28T09:00:00Z") // 1000)

    def test_old_daylight_saving_dates(self):
        # Brazil was at UTC-2 in January 2019.
        self.assertEqual(server_to_utc_ms(ms("2019-01-15T09:00:00Z")), ms("2019-01-15T11:00:00Z"))
        self.assertEqual(utc_ms_to_server_s(ms("2019-01-15T11:00:00Z")), ms("2019-01-15T09:00:00Z") // 1000)


class SkewTest(unittest.TestCase):
    def test_uses_the_smallest_difference_of_the_last_minute(self):
        m = SkewMeter()
        self.assertIsNone(m.value(0))
        for pc, late in ((1000, 4000), (2000, 700), (3000, 2000)):
            m.add(pc, pc - late)
        self.assertEqual(m.value(3000), 700)
        self.assertEqual(m.value(62_001), 2000)
        self.assertIsNone(m.value(64_000))

    def test_sees_a_wrong_time_zone_and_keeps_the_sign(self):
        m = SkewMeter()
        m.add(0, -3_600_000)
        self.assertEqual(m.value(0), 3_600_000)
        n = SkewMeter()
        n.add(0, 45_000)
        self.assertEqual(n.value(0), -45_000)
