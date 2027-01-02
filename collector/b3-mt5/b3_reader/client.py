"""Delivers messages to the Beebots B3 engine on this same computer."""

import json
import re
import time
import urllib.error
import urllib.request
import uuid
from collections.abc import Callable


class EngineDown(Exception):
    """The message was not accepted; nothing may be considered delivered."""


def pc_now_ms() -> int:
    return time.time_ns() // 1_000_000


class EngineClient:
    def __init__(self, base: str, token: str, now_ms: Callable[[], int] = pc_now_ms) -> None:
        if not re.fullmatch(r"http://127\.0\.0\.1:\d{1,5}", base):
            raise ValueError("o motor precisa estar neste computador (http://127.0.0.1:porta)")
        self._base = base
        self._token = token
        self._now_ms = now_ms
        self._reader = str(uuid.uuid4())
        self._seq = 0
        # Never through a system proxy: these are local messages.
        self._http = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def state(self) -> dict:
        return self._call("GET", "/b3/ingest/state")

    def send(self, type: str, data, **extra) -> dict:
        self._seq += 1
        return self._call("POST", "/b3/ingest", {"v": 1, "reader": self._reader, "seq": self._seq, "sentAt": self._now_ms(), "type": type, "data": data, **extra})

    def _call(self, method: str, path: str, body=None) -> dict:
        req = urllib.request.Request(self._base + path, method=method, headers={"Authorization": f"Bearer {self._token}", "Content-Type": "application/json"})
        if body is not None:
            req.data = json.dumps(body, allow_nan=False).encode()
        try:
            with self._http.open(req, timeout=10) as res:
                return json.load(res)
        except urllib.error.HTTPError as e:
            with e:
                detail = e.read(300).decode("utf-8", "replace")
            raise EngineDown(f"o motor recusou a mensagem ({e.code}): {detail}") from None
        except (OSError, ValueError) as e:
            raise EngineDown(f"o motor não respondeu: {e}") from None
