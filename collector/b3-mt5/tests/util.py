from datetime import datetime


def ms(iso: str) -> int:
    """'2026-12-28T12:00:00Z' (or with -03:00) as epoch milliseconds."""
    return round(datetime.fromisoformat(iso).timestamp() * 1000)
