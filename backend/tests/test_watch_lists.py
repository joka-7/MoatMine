"""Named watch lists: the /watch-lists routes and how they follow the watchlist."""

from typing import Any

import pytest

from tests.conftest import auth

ME = auth("lists-user")
OTHER = auth("lists-other")


@pytest.fixture(autouse=True)
def empty(client: Any) -> None:
    client.delete("/me/data", headers=ME)
    client.delete("/me/data", headers=OTHER)


def _create(client: Any, name: str) -> int:
    return int(client.post("/watch-lists", json={"name": name}, headers=ME).json()["id"])


def _lists(client: Any) -> dict[str, list[str]]:
    return {row["name"]: row["symbols"] for row in client.get("/watch-lists", headers=ME).json()}


def _watched(client: Any) -> list[str]:
    return [row["symbol"] for row in client.get("/watchlist", headers=ME).json()]


def test_create_trims_the_name_and_refuses_a_blank_long_or_repeated_one(client: Any) -> None:
    created = client.post("/watch-lists", json={"name": "  Chips "}, headers=ME)

    assert (created.status_code, created.json()["name"], created.json()["symbols"]) == (201, "Chips", [])
    assert [client.post("/watch-lists", json={"name": n}, headers=ME).status_code for n in ("  ", "x" * 61, "Chips")] == [422, 422, 409]
    assert client.post("/watch-lists", json={"name": "Chips"}, headers=OTHER).status_code == 201


def test_rename_changes_the_name_and_refuses_one_in_use(client: Any) -> None:
    chips = _create(client, "Chips")
    _create(client, "Banks")

    assert client.put(f"/watch-lists/{chips}", json={"name": "Banks"}, headers=ME).status_code == 409
    assert client.put(f"/watch-lists/{chips}", json={"name": "Semis"}, headers=ME).json()["name"] == "Semis"
    assert set(_lists(client)) == {"Semis", "Banks"}


def test_a_stock_can_be_on_several_lists_and_is_watched_once(client: Any) -> None:
    chips, later = _create(client, "Chips"), _create(client, "Later")
    client.post("/watchlist", json={"symbol": "NVDA", "note": "why", "alert_above": 900}, headers=ME)

    for path in (f"/watch-lists/{chips}/symbols/nvda", f"/watch-lists/{chips}/symbols/NVDA", f"/watch-lists/{later}/symbols/NVDA", f"/watch-lists/{chips}/symbols/AMD"):
        assert client.put(path, headers=ME).status_code == 204

    assert _lists(client) == {"Chips": ["AMD", "NVDA"], "Later": ["NVDA"]}
    assert _watched(client) == ["AMD", "NVDA"]
    assert client.get("/watchlist", headers=ME).json()[1]["alert_above"] == 900


def test_taking_a_stock_off_a_list_or_deleting_the_list_keeps_it_watched(client: Any) -> None:
    chips, later = _create(client, "Chips"), _create(client, "Later")
    client.put(f"/watch-lists/{chips}/symbols/NVDA", headers=ME)
    client.put(f"/watch-lists/{later}/symbols/NVDA", headers=ME)

    assert client.delete(f"/watch-lists/{chips}/symbols/NVDA", headers=ME).status_code == 204
    assert _lists(client) == {"Chips": [], "Later": ["NVDA"]}
    assert client.delete(f"/watch-lists/{later}", headers=ME).status_code == 204

    assert _lists(client) == {"Chips": []}
    assert _watched(client) == ["NVDA"]


def test_a_stock_no_longer_watched_leaves_its_lists(client: Any) -> None:
    chips = _create(client, "Chips")
    client.put(f"/watch-lists/{chips}/symbols/NVDA", headers=ME)
    item = client.get("/watchlist", headers=ME).json()[0]["id"]

    client.delete(f"/watchlist/{item}", headers=ME)
    client.post("/watchlist", json={"symbol": "TSLA"}, headers=ME)

    assert _lists(client) == {"Chips": []}


@pytest.mark.parametrize("symbol", ["A B", "A" * 17, "%3Cb%3E"])
def test_text_that_is_not_a_ticker_is_refused(client: Any, symbol: str) -> None:
    assert client.put(f"/watch-lists/{_create(client, 'Chips')}/symbols/{symbol}", headers=ME).status_code == 422


@pytest.mark.parametrize(("method", "path"), [
    ("PUT", ""), ("DELETE", ""), ("PUT", "/symbols/NVDA"), ("DELETE", "/symbols/NVDA"),
])
def test_another_users_list_cannot_be_seen_or_changed(client: Any, method: str, path: str) -> None:
    chips = _create(client, "Chips")
    client.put(f"/watch-lists/{chips}/symbols/NVDA", headers=ME)

    body = {"name": "Mine"} if method == "PUT" and not path else None
    assert client.request(method, f"/watch-lists/{chips}{path}", json=body, headers=OTHER).status_code == 404
    assert client.get("/watch-lists", headers=OTHER).json() == []
    assert _lists(client) == {"Chips": ["NVDA"]}


def test_export_and_delete_cover_the_lists(client: Any) -> None:
    client.put(f"/watch-lists/{_create(client, 'Chips')}/symbols/NVDA", headers=ME)

    exported = client.get("/me/data", headers=ME).json()["watch_lists"]
    counts = client.delete("/me/data", headers=ME).json()

    assert [(row["name"], row["symbols"]) for row in exported] == [("Chips", ["NVDA"])]
    assert (counts["watch_lists"], counts["watch_list_items"], counts["watchlist"]) == (1, 1, 1)
    assert client.get("/me/data", headers=ME).json()["watch_lists"] == []
