"""The only module that touches Nelogica's ProfitDLL, in market-data mode. The library can also send orders: none of
those functions is declared here, and tests/test_readonly.py fails if one ever is.

Layouts follow the vendor's documentation as published by two independent open-source wrappers (profitdll-wrapper 0.4.1
and ProfitDLL4Dotnet 1.0.0, for library version 4.0.0.x). Check them against the PDF that comes with ProfitDLL.zip."""

import ctypes
from ctypes import POINTER, Structure, byref, c_double, c_int32, c_int64, c_size_t, c_ubyte, c_uint32, c_uint16, c_void_p, c_wchar_p
from datetime import datetime, timezone

# Functions and callbacks use the Windows "stdcall" convention. Elsewhere only the tests load a library.
_callback = ctypes.WINFUNCTYPE if hasattr(ctypes, "WINFUNCTYPE") else ctypes.CFUNCTYPE

EDITED, LAST_PACKET = 1, 2
THEORETICAL = 1


class _SystemTime(Structure):
    _fields_ = [(n, c_uint16) for n in ("year", "month", "weekday", "day", "hour", "minute", "second", "ms")]


class _Trade(Structure):
    _fields_ = [
        ("version", c_ubyte), ("date", _SystemTime), ("number", c_uint32), ("price", c_double), ("quantity", c_int64),
        ("volume", c_double), ("buyer", c_int32), ("seller", c_int32), ("kind", c_ubyte),
    ]


class _Asset(Structure):
    _fields_ = [("version", c_ubyte), ("ticker", c_wchar_p), ("exchange", c_wchar_p), ("feed", c_ubyte)]


class _AssetOld(Structure):
    _fields_ = [("ticker", c_wchar_p), ("exchange", c_wchar_p), ("feed", c_int32)]


class _PriceGroup(Structure):
    _fields_ = [("version", c_ubyte), ("price", c_double), ("count", c_int64), ("quantity", c_int64), ("flags", c_uint32)]


_StateCb = _callback(None, c_int32, c_int32)
_ProgressCb = _callback(None, _AssetOld, c_int32)
_DailyCb = _callback(None, _AssetOld, c_wchar_p, *[c_double] * 10, *[c_int32] * 7)
_TradeCb = _callback(None, _Asset, c_size_t, c_uint32)

SIGNATURES = {
    # key, user, secret, state, new trade, daily, price book, offer book, history trade, progress, tiny book
    "DLLInitializeMarketLogin": [c_wchar_p, c_wchar_p, c_wchar_p, _StateCb, c_void_p, _DailyCb, c_void_p, c_void_p, c_void_p, _ProgressCb, c_void_p],
    "DLLFinalize": [],
    "SetTradeCallbackV2": [_TradeCb],
    "SetHistoryTradeCallbackV2": [_TradeCb],
    "SubscribeTicker": [c_wchar_p, c_wchar_p],
    "SubscribePriceDepth": [POINTER(_Asset)],
    "TranslateTrade": [c_size_t, POINTER(_Trade)],
    "GetHistoryTrades": [c_wchar_p, c_wchar_p, c_wchar_p, c_wchar_p],
    "GetPriceGroup": [POINTER(_Asset), c_ubyte, c_int32, POINTER(_PriceGroup)],
}


def load(path: str):
    return ctypes.WinDLL(path)


class ProfitDll:
    def __init__(self, lib) -> None:
        self._lib = lib
        self._fn = {}
        for name, args in SIGNATURES.items():
            fn = getattr(self._lib, name)
            fn.argtypes, fn.restype = args, c_int32
            self._fn[name] = fn
        self._days: dict[tuple[int, int, int], int] = {}
        self._keep: tuple = ()

    def connect(self, key: str, user: str, secret: str, on) -> int:
        """`on` has state, daily, progress, trade and history. They run on the library's own thread: be quick, call nothing back."""

        def trade(asset, pointer, flags):
            t = self._translate(pointer)
            if t:
                on.trade(asset.ticker, *t[:5], bool(flags & EDITED), *t[5:])

        def history(asset, pointer, flags):
            t = self._translate(pointer)
            if t:
                on.history(asset.ticker, *t[:5], bool(flags & EDITED), bool(flags & LAST_PACKET))

        # The library keeps raw pointers to these: if Python freed them, the process would crash.
        self._keep = (
            _StateCb(on.state),
            _DailyCb(lambda asset, day, *v: on.daily(asset.ticker, day, v[6], v[7])),
            _ProgressCb(lambda asset, percent: on.progress(asset.ticker, percent)),
            _TradeCb(trade),
            _TradeCb(history),
        )
        state, daily, progress, live, past = self._keep
        code = self._fn["DLLInitializeMarketLogin"](key, user, secret, state, None, daily, None, None, None, progress, None)
        return code or self._fn["SetTradeCallbackV2"](live) or self._fn["SetHistoryTradeCallbackV2"](past)

    def subscribe(self, ticker: str, exchange: str) -> int:
        return self._fn["SubscribeTicker"](ticker, exchange) or self._fn["SubscribePriceDepth"](byref(self._asset(ticker, exchange)))

    def top(self, ticker: str, exchange: str, side: int) -> tuple[float, bool] | None:
        """Best price of a side (0 buy, 1 sell), and whether it is only the theoretical price of an auction."""
        g = _PriceGroup()
        if self._fn["GetPriceGroup"](byref(self._asset(ticker, exchange)), side, 0, byref(g)):
            return None
        return g.price, bool(g.flags & THEORETICAL)

    def levels(self, ticker: str, exchange: str, side: int, most: int) -> list[tuple[float, int, int]] | None:
        """Price, contracts and orders of a side of the book, best first. None in an auction, whose price is theoretical."""
        out = []
        asset, g = self._asset(ticker, exchange), _PriceGroup()
        for position in range(most):
            if self._fn["GetPriceGroup"](byref(asset), side, position, byref(g)):
                break
            if g.flags & THEORETICAL:
                return None
            out.append((g.price, g.quantity, g.count))
        return out

    def request_history(self, ticker: str, exchange: str, start: str, end: str) -> int:
        """Dates as DD/MM/YYYY HH:MM:SS, exchange time."""
        return self._fn["GetHistoryTrades"](ticker, exchange, start, end)

    def close(self) -> None:
        self._fn["DLLFinalize"]()

    @staticmethod
    def _asset(ticker: str, exchange: str) -> _Asset:
        return _Asset(0, ticker, exchange, 0)

    def _translate(self, pointer: int) -> tuple[int, float, int, int, int, int, int] | None:
        """Exchange wall-clock ms (as if it were UTC), price, quantity, number, kind, buying and selling broker. Only valid inside a callback."""
        t = _Trade()
        if self._fn["TranslateTrade"](pointer, byref(t)):
            return None
        d = t.date
        day = (d.year, d.month, d.day)
        start = self._days.get(day)
        if start is None:
            start = self._days[day] = int(datetime(*day, tzinfo=timezone.utc).timestamp()) * 1000
        return start + ((d.hour * 60 + d.minute) * 60 + d.second) * 1000 + d.ms, t.price, t.quantity, t.number, t.kind, t.buyer, t.seller
