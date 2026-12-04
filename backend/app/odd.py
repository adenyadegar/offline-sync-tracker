"""Charges worth a second look.

* **Bigger than usual** - at least 2.5 times what's typical at that merchant
  (the median of its charges over the year before, at least 3 of them), and
  at least $20 more.
* **Charged twice?** - the same amount at the same merchant on the same card,
  the same day. Sometimes that's two coffees; sometimes it's a double charge,
  or a pending charge the bank never tied to its posted one.

Only charges the bank brought in are flagged - an expense typed in by hand is
one its owner already knows about - but everything in the ledger counts as
history. Used when an import brings new charges in (a notification), and for
the app's "Worth a look" list.
"""

from __future__ import annotations

from datetime import date, timedelta
from statistics import median
from typing import Any

from .banking import _merchant_key
from .models import Entry

BIG_FACTOR = 2.5
BIG_EXTRA_CENTS = 2000
MIN_HISTORY = 3
HISTORY_DAYS = 365


def find_odd(entries: list[Entry], since: str, only: set[str] | None = None) -> list[dict[str, Any]]:
    """Odd charges on or after ``since`` (YYYY-MM-DD), newest first; ``only`` limits it to those entry ids."""
    groups: dict[str, list[tuple[Entry, dict]]] = {}
    for entry in entries:
        fields = entry.fields or {}
        key = _merchant_key(fields.get("merchant", ""))
        if entry.deleted or not key or int(fields.get("amount_cents", 0)) <= 0:
            continue
        if not fields.get("occurred_on"):
            continue
        groups.setdefault(key, []).append((entry, fields))

    found = []
    for group in groups.values():
        # Oldest first; on the same day, the one that arrived first comes first.
        group.sort(key=lambda ef: (ef[1]["occurred_on"], ef[0].created_at, ef[0].id))
        for i, (entry, fields) in enumerate(group):
            on = fields["occurred_on"]
            if on < since or not entry.id.startswith("plaid-") or (only is not None and entry.id not in only):
                continue
            amount = int(fields["amount_cents"])
            brief = {
                "entry_id": entry.id,
                "merchant": fields.get("merchant", ""),
                "amount_cents": amount,
                "occurred_on": on,
                "bank": fields.get("bank", ""),
                "category": fields.get("category", "other"),
            }
            twin = next(
                (
                    other for other, theirs in group[:i]
                    if theirs["occurred_on"] == on
                    and int(theirs["amount_cents"]) == amount
                    and fields.get("bank")
                    and theirs.get("bank") == fields.get("bank")
                ),
                None,
            )
            if twin is not None:
                found.append({**brief, "kind": "twice", "other_entry_id": twin.id})
                continue
            try:
                day = date.fromisoformat(on)
            except ValueError:
                continue
            year_before = (day - timedelta(days=HISTORY_DAYS)).isoformat()
            history = [int(theirs["amount_cents"]) for _, theirs in group if year_before <= theirs["occurred_on"] < on]
            if len(history) < MIN_HISTORY:
                continue
            typical = round(median(history))
            if amount >= typical * BIG_FACTOR and amount - typical >= BIG_EXTRA_CENTS:
                found.append({**brief, "kind": "bigger", "typical_cents": typical})

    found.sort(key=lambda o: (o["occurred_on"], o["entry_id"]), reverse=True)
    return found


def money(cents: int) -> str:
    return f"${cents / 100:,.2f}"


def describe(odd: dict[str, Any]) -> tuple[str, str]:
    """(title, body) for a notification about this charge."""
    where = odd["merchant"] or "a merchant"
    card = f" on {odd['bank']}" if odd.get("bank") else ""
    if odd["kind"] == "twice":
        return (f"Charged twice at {where}?",
                f"{money(odd['amount_cents'])} twice the same day{card}. Worth checking with the bank.")
    return (f"Bigger than usual at {where}",
            f"{money(odd['amount_cents'])}{card}. It's usually about {money(odd['typical_cents'])}.")
