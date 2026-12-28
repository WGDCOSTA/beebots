"""The promise of this program, checked on its source: it can look, never trade, and never sees a broker password."""

import ast
import unittest
from pathlib import Path

ALLOWED = {
    "initialize", "shutdown", "terminal_info", "symbols_get", "symbol_info", "symbol_info_tick", "symbol_select",
    "copy_rates_range", "copy_rates_from_pos", "copy_ticks_range", "COPY_TICKS_ALL",
    "market_book_add", "market_book_get", "BOOK_TYPE_SELL", "BOOK_TYPE_BUY", "TIMEFRAME_M1", "TIMEFRAME_D1",
}
# ProfitDLL can also send orders. These are the only functions of it this program may even declare.
PROFIT_ALLOWED = {
    "DLLInitializeMarketLogin", "DLLFinalize", "SetTradeCallbackV2", "SetHistoryTradeCallbackV2", "SubscribeTicker",
    "SubscribePriceDepth", "TranslateTrade", "GetHistoryTrades", "GetPriceGroup",
}
FORBIDDEN_TEXT = [
    "DLLInitializeLogin", "SendOrder", "SendBuy", "SendSell", "SendMarket", "SendStop", "SendZero", "SendChange", "SendCancel", "GetAccount", "GetPosition",
    "order_send", "order_check", "order_calc", "positions_", "orders_", "history_deals", "history_orders", "account_info", "login=", "password="]
SOURCES = sorted((Path(__file__).parent.parent / "b3_reader").glob("*.py"))


def problems(source: str, name: str) -> list[str]:
    out = [f"{name}: {t}" for t in FORBIDDEN_TEXT if t in source.replace(" ", "")]
    parents = {}
    tree = ast.parse(source)
    for node in ast.walk(tree):
        for child in ast.iter_child_nodes(node):
            parents[child] = node
    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)) and name != "profit_dll.py" and "ctypes" in ast.unparse(node):
            out.append(f"{name}: ctypes")
        if isinstance(node, ast.Name) and node.id == "getattr" and name == "profit_dll.py" and "getattr(self._lib, name)" not in ast.unparse(parents[node]):
            out.append(f"{name}: getattr")
        if isinstance(node, ast.Attribute) and node.value.__class__ is ast.Attribute and node.value.attr == "_lib":
            out.append(f"{name}: _lib.{node.attr}")
        if isinstance(node, ast.ImportFrom) and (node.module or "").startswith("MetaTrader5"):
            out.append(f"{name}: from-import")
        if isinstance(node, ast.Import) and any(a.name.startswith("MetaTrader5") and (name != "mt5_source.py" or a.asname != "mt5") for a in node.names):
            out.append(f"{name}: import")
        if isinstance(node, ast.Name) and node.id in ("importlib", "__import__", "eval", "exec"):
            out.append(f"{name}: {node.id}")
        # The module may only ever appear as mt5.<allowed name>: no alias, no getattr, no passing it around.
        if isinstance(node, ast.Name) and node.id == "mt5" and name == "mt5_source.py":
            up = parents[node]
            if not (isinstance(up, ast.Attribute) and up.attr in ALLOWED):
                out.append(f"{name}:{node.lineno}: mt5.{getattr(up, 'attr', '?')}")
    return out


class ReadOnlyTest(unittest.TestCase):
    def test_only_allowed_mt5_functions(self):
        self.assertIn("mt5_source.py", [p.name for p in SOURCES])
        self.assertEqual([x for p in SOURCES for x in problems(p.read_text("utf-8"), p.name)], [])

    def test_the_check_itself_catches_cheating(self):
        head = "import MetaTrader5 as mt5\n"
        for bad in ("mt5.order_send({})", "getattr(mt5, 'x')()", "a = mt5", "mt5.initialize(login=1)", "mt5.last_error()"):
            self.assertTrue(problems(head + bad, "mt5_source.py"), bad)
        for bad in ("import ctypes", "from ctypes import WinDLL"):
            self.assertTrue(problems(bad, "app.py"), bad)
        for bad in ("self._lib.Foo()", "getattr(self._lib, 'Foo')", "x = 'SendOrder'"):
            self.assertTrue(problems(bad, "profit_dll.py"), bad)
        self.assertTrue(problems(head, "app.py"))
        self.assertTrue(problems("from MetaTrader5 import initialize", "mt5_source.py"))
        self.assertEqual(problems(head + "mt5.shutdown()", "mt5_source.py"), [])
