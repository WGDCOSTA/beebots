import ctypes
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from b3_reader.profit_dll import SIGNATURES, ProfitDll

from .test_readonly import PROFIT_ALLOWED
from .util import ms


@unittest.skipUnless(shutil.which("cc"), "needs a C compiler")
class ProfitDllTest(unittest.TestCase):
    """Drives the real ctypes declarations against a C library with the documented layouts."""

    def test_round_trip(self):
        got = []
        note = lambda name: lambda *a: got.append((name, *a))  # noqa: E731
        with tempfile.TemporaryDirectory() as d:
            so = Path(d) / "stub.so"
            subprocess.run(["cc", "-shared", "-fPIC", "-o", str(so), str(Path(__file__).with_name("profit_stub.c"))], check=True)
            dll = ProfitDll(ctypes.CDLL(str(so)))
            on = SimpleNamespace(state=note("state"), daily=note("daily"), progress=note("progress"), trade=note("trade"), history=note("history"))
            self.assertEqual(dll.connect("chave", "usuário", "segredo", on), 0)
            self.assertEqual(got, [("state", 0, 0), ("state", 2, 4), ("state", 3, 0)])
            got.clear()
            self.assertEqual(dll.subscribe("WING27", "F"), 0)
            local = ms("2026-12-28T12:34:56Z") + 789
            self.assertEqual(got, [("daily", "WING27", "28/12/2026 12:34:56.000", 170000.0, 150000.0), ("trade", "WING27", local, 160005.0, 3, 77, 2, True, 85, 8)])
            got.clear()
            self.assertEqual(dll.request_history("WING27", "F", "28/12/2026 09:00:00", "28/12/2026 10:00:00"), 0)
            self.assertEqual(got, [("history", "WING27", local, 160005.0, 3, 77, 2, False, True), ("progress", "WING27", 100)])
            self.assertNotEqual(dll.request_history("WING27", "F", "01/01/2026 09:00:00", "x"), 0)
            self.assertEqual(dll.top("WING27", "F", 0), (160000.0, True))
            self.assertIsNone(dll.top("WING27", "F", 1))
            self.assertEqual(dll.levels("WDOF27", "F", 0, 10), [(5500.0, 5, 1), (5499.5, 5, 2), (5499.0, 5, 3)])
            self.assertEqual(len(dll.levels("WDOF27", "F", 0, 2)), 2)
            self.assertEqual(dll.levels("WDOF27", "F", 1, 10), [])
            self.assertIsNone(dll.levels("WING27", "F", 0, 10), "the theoretical price of an auction is no book")
            dll.close()

    def test_declares_only_market_data_functions(self):
        self.assertEqual(set(SIGNATURES), PROFIT_ALLOWED)
