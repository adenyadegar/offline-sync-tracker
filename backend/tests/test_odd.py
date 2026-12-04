"""Charges worth a second look: bigger than usual, or seemingly charged twice."""

from __future__ import annotations

from datetime import date, timedelta

from .conftest import USER_B, auth
from .test_bank import connect, plaid, txn  # noqa: F401 - fixtures
from .test_notify import outbox, subscribe  # noqa: F401 - fixtures


def ago(days: int) -> str:
    return (date.today() - timedelta(days=days)).isoformat()


def odd(client, headers=None):
    response = client.get("/api/bank/odd-charges", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()["charges"]


def usual_uber(phone, *amounts):
    """A history of rides, typed in a week or more apart."""
    for i, cents in enumerate(amounts):
        phone.create(f"ride-{i}", occurred_on=ago(60 - i * 10), amount_cents=cents, merchant="Uber")


def test_a_charge_much_bigger_than_usual_is_flagged(client, plaid, phone):  # noqa: F811
    usual_uber(phone, 2000, 1800, 2200)
    plaid.queue(added=[txn("t1", 84.20, ago(0), merchant="Uber"), txn("t2", 21.0, ago(1), merchant="Uber")])
    connect(client)

    [flagged] = odd(client)
    assert (flagged["entry_id"], flagged["kind"], flagged["amount_cents"]) == ("plaid-t1", "bigger", 8420)
    assert flagged["typical_cents"] == 2050  # the median of 18, 20, 21 and 22 dollars
    assert flagged["bank"] == "Chase ••1234"


def test_bigger_needs_a_history_and_a_real_difference(client, plaid, phone):  # noqa: F811
    usual_uber(phone, 2000, 2000)  # only two before
    plaid.queue(added=[txn("t1", 90.0, ago(0), merchant="Uber")])
    connect(client)
    assert odd(client) == []

    usual_uber(phone, 400, 400, 400)  # small amounts: 3x more, but only $8 more
    plaid.queue(added=[txn("t2", 12.0, ago(0), merchant="Uber")])
    client.post("/api/bank/refresh", json={"force": True})
    assert [o["entry_id"] for o in odd(client)] == ["plaid-t1"]


def test_the_same_charge_twice_on_one_card_the_same_day_is_flagged(client, plaid, phone):  # noqa: F811
    plaid.queue(added=[
        txn("t1", 4.5, ago(0), merchant="Kaffi"),
        txn("t2", 4.5, ago(0), merchant="Kaffi"),
        txn("t3", 4.5, ago(0), merchant="Kaffi", account="acc-2"),  # another card
        txn("t4", 4.5, ago(1), merchant="Kaffi"),  # another day
    ])
    connect(client)
    assert [(o["entry_id"], o["kind"], o["other_entry_id"]) for o in odd(client)] == [("plaid-t2", "twice", "plaid-t1")]


def test_expenses_typed_in_by_hand_are_never_flagged(client, plaid, phone):  # noqa: F811
    usual_uber(phone, 2000, 2000, 2000)
    phone.create("big", occurred_on=ago(0), amount_cents=9000, merchant="Uber")
    phone.create("a", occurred_on=ago(0), amount_cents=450, merchant="Kaffi")
    phone.create("b", occurred_on=ago(0), amount_cents=450, merchant="Kaffi")
    assert odd(client) == []


def test_old_and_deleted_charges_drop_off_the_list(client, plaid, phone):  # noqa: F811
    plaid.queue(added=[txn("t1", 4.5, ago(20), merchant="Kaffi"), txn("t2", 4.5, ago(20), merchant="Kaffi"),
                       txn("t3", 9.0, ago(0), merchant="Bistro"), txn("t4", 9.0, ago(0), merchant="Bistro")])
    connect(client)
    assert [o["entry_id"] for o in odd(client)] == ["plaid-t4"]  # the Kaffi pair is three weeks old
    entry = next(c for c in phone.pull() if c["id"] == "plaid-t3")
    phone.delete("plaid-t3", entry["rev"])  # the double was one too many in the ledger
    assert odd(client) == []
    assert odd(client, headers=auth(USER_B)) == []


def test_an_odd_new_charge_is_announced_once_in_its_own_words(client, plaid, phone, outbox):  # noqa: F811
    subscribe(client)
    usual_uber(phone, 2000, 1800, 2200)
    plaid.queue(added=[txn("t1", 84.20, ago(0), merchant="Uber"),
                       txn("t2", 4.5, ago(0), merchant="Kaffi"), txn("t3", 4.5, ago(0), merchant="Kaffi")])
    connect(client)

    assert sorted(p["title"] for _, p in outbox) == ["Bigger than usual at Uber", "Charged twice at Kaffi?"]
    uber = next(p for _, p in outbox if p["title"].startswith("Bigger"))
    assert uber["body"] == "$84.20 on Chase ••1234. It's usually about $20.00."
    assert uber["url"] == "/?tab=expenses"
