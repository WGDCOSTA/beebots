import unittest
from datetime import date

from b3_reader.contracts import Candidate, is_contract, pick_active

from .util import ms

FEB = ms("2027-02-17T18:00:00-03:00")
APR = ms("2027-04-14T18:00:00-03:00")
TODAY = date(2027, 1, 4)


class ContractsTest(unittest.TestCase):
    def test_picks_the_most_traded_contract(self):
        self.assertEqual(pick_active([Candidate("WINJ27", APR, 5), Candidate("WING27", FEB, 100)], TODAY), "WING27")
        self.assertEqual(pick_active([Candidate("WINJ27", APR, 500), Candidate("WING27", FEB, 100)], TODAY), "WINJ27")

    def test_leaves_a_contract_expiring_today(self):
        jan = ms("2027-01-04T18:00:00-03:00")
        c = [Candidate("WDOF27", jan, 900), Candidate("WDOG27", ms("2027-02-01T18:00:00-03:00"), 10)]
        self.assertEqual(pick_active(c, TODAY), "WDOG27")
        self.assertIsNone(pick_active(c[:1], TODAY))

    def test_picks_the_nearest_without_volume_or_on_a_tie(self):
        self.assertEqual(pick_active([Candidate("WINJ27", APR, 0), Candidate("WING27", FEB, 0)], TODAY), "WING27")
        self.assertEqual(pick_active([Candidate("WINJ27", APR, 7), Candidate("WING27", FEB, 7)], TODAY), "WING27")

    def test_unknown_expiry_comes_last_on_a_tie(self):
        self.assertEqual(pick_active([Candidate("WINJ27", None, 0), Candidate("WING27", FEB, 0)], TODAY), "WING27")
        self.assertEqual(pick_active([Candidate("WINJ27", None, 9), Candidate("WING27", FEB, 0)], TODAY), "WINJ27")

    def test_none_when_nothing_is_listed(self):
        self.assertIsNone(pick_active([], TODAY))

    def test_rejects_series_and_options(self):
        self.assertTrue(is_contract("WIN", "WING27"))
        for s in ("WIN$N", "WINFUT", "WING27C1", "WINA27", "WDOG27", "WING27\n"):
            self.assertFalse(is_contract("WIN", s), s)
