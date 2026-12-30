"""The promise of this version, checked on its source: it cannot reach a real MetaTrader, a network or a password."""

import ast
import re
import subprocess
import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

from b3_operador import hours

HERE = Path(__file__).parent.parent
SOURCES = sorted((HERE / "b3_operador").glob("*.py"))
ALLOWED = {"collections", "dataclasses", "datetime", "json", "math", "pathlib", "re", "sqlite3", "sys", "tempfile", "time", "typing", "zoneinfo", "argparse"}
CALENDAR = (HERE.parent.parent / "src" / "b3" / "calendar-data.ts").read_text("utf-8")


def outside(source: str) -> list[str]:
    out = [t for t in ("order_send", "password", "senha=") if t in source]
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            out += [a.name for a in node.names if a.name.split(".")[0] not in ALLOWED]
        if isinstance(node, ast.ImportFrom) and not node.level and (node.module or "").split(".")[0] not in ALLOWED:
            out.append(node.module or "?")
        if isinstance(node, ast.Name) and node.id in ("__import__", "eval", "exec", "importlib"):
            out.append(node.id)
    return out


class SafetyTest(unittest.TestCase):
    def test_no_way_out(self):
        self.assertGreater(len(SOURCES), 5)
        self.assertEqual({p.name: outside(p.read_text("utf-8")) for p in SOURCES if outside(p.read_text("utf-8"))}, {})
        for bad in ("import MetaTrader5 as mt5", "from MetaTrader5 import initialize", "import socket", "import urllib.request", "__import__('x')", "import ctypes", "import subprocess"):
            self.assertTrue(outside(bad), bad)

    def test_the_same_calendar_as_the_engine(self):
        rules = re.findall(r'from: "(.+?)",.*?to: "(.+?)",.*?win: \{ open: "(.+?)", close: "(.+?)" \},\s*wdo: \{ open: "(.+?)", close: "(.+?)" \}', CALENDAR, re.S)
        self.assertEqual([tuple(r) for r in rules], [(a, b, *h["WIN"], *h["WDO"]) for a, b, h in hours.HOURS])
        closed, late = CALENDAR.split("export const LATE_OPEN")
        self.assertEqual(set(re.findall(r'\{ date: "(.+?)", reason', closed)), hours.CLOSED)
        self.assertEqual(dict(re.findall(r'\{ date: "(.+?)", open: "(.+?)"', late)), hours.LATE_OPEN)
        self.assertGreater(len(hours.CLOSED), 10)

    def test_saturday(self):
        d = date(2027, 1, 9)
        self.assertEqual([hours.session("WIN", (d + timedelta(n)).isoformat()).status for n in (0, 1, 2)], ["fechado", "fechado", "aberto"])

    def test_the_demonstration_runs_and_says_what_happened(self):
        r = subprocess.run([sys.executable, "-m", "b3_operador", "demonstrar"], cwd=HERE, capture_output=True, text=True, encoding="utf-8", timeout=60, env={"PYTHONIOENCODING": "utf-8", "PATH": ""})
        self.assertEqual((r.returncode, r.stderr), (0, ""))
        for text in ("simulado", "stop", "botão", "recusad"):
            self.assertIn(text, r.stdout)
