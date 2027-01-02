"""Hostex de mentira para el ambiente de pruebas (feature 063).

Ese ambiente nunca lee nada real, así que el lector de Hostex recibe aquí respuestas inventadas
con la forma de la documentación. Se prueba el adaptador de verdad; solo cambia el transporte.
Las claves `vencida` y `sin-plan` simulan los dos rechazos que el anfitrión puede encontrar.

Features 065 y 066: también recibe precios, estadía mínima y fechas; valida lo que la documentación
exige y lo muestra al releer. Lo recuerda solo mientras vive el cliente. Los demás casos simulan lo
que puede salir mal; cuánto tarda el Hostex real no se sabe todavía.
"""

from __future__ import annotations

import json
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date, timedelta

import httpx

DEMO_TOKEN = "demo"
#: Qué se puede probar y con qué respuestas de Hostex.
SCENARIOS = {
    "price": ("ok", "slow", "partial", "currency"),
    "min_stay": ("ok", "slow", "partial", "stricter"),
    "block": ("ok", "slow", "rejected"),
    "open": ("ok", "booked", "slow"),
}
#: (canal, anuncio, proporción sobre el precio base, solo lectura)
_LISTINGS = (("airbnb", "demo-airbnb", 110, False), ("booking.com", "demo-booking", 100, False),
             ("vrbo", "demo-vrbo", -1, True))


@dataclass
class _State:
    scenario: str = "ok"
    prices: dict = field(default_factory=dict)
    min_stay: dict = field(default_factory=dict)
    closed: set[date] = field(default_factory=set)
    booked: date | None = None  # una reserva de una noche, además de las de ejemplo
    stays: list[dict] | None = None  # en vez de las de ejemplo (feature 067)


def _fail(code: int) -> httpx.Response:
    return httpx.Response(200, json={"request_id": "DEMO", "error_code": code, "error_msg": "demo"})


def _ok(**data) -> httpx.Response:
    return httpx.Response(200, json={"request_id": "DEMO", "error_code": 200, "error_msg": "Done.",
                                     "data": data})


def _money(amount: int, currency: str = "COP") -> dict:
    return {"currency": currency, "amount": amount}


def _reservations(state: _State) -> list[dict]:
    if state.stays is not None:
        return state.stays
    today = date.today()

    def stay(n: int, channel: str, start: int, nights: int, amount: int, fee: int,
             status: str = "accepted") -> dict:
        a = today + timedelta(days=start)
        return {
            "reservation_code": f"0-DEMO{n}", "stay_code": f"0-DEMO{n}", "property_id": 1001,
            "channel_id": f"DEMO{n}",
            "channel_type": channel, "listing_id": "demo", "status": status,
            "check_in_date": a.isoformat(),
            "check_out_date": (a + timedelta(days=nights)).isoformat(),
            "guest_name": "Huésped de ejemplo",
            "rates": {"rate": _money(amount), "commission": _money(fee)},
        }

    return [
        stay(1, "airbnb", 4, 3, 1_050_000, 162_750),
        stay(2, "booking.com", 12, 2, 720_000, 108_000),
        stay(3, "booking.com", 20, 2, 700_000, 105_000, "cancelled"),
        stay(4, "airbnb", 25, 2, 690_000, 106_950, "wait_accept"),
        stay(5, "airbnb", -30, 4, 1_360_000, 210_800),
        *([stay(6, "booking.com", (state.booked - today).days, 1, 350_000, 52_500)]
          if state.booked else []),
    ]


@dataclass(frozen=True)
class _Side:
    """La misma reserva vista por un Channel Manager. `start`: días desde hoy."""

    number: str
    start: int
    nights: int
    amount: int
    status: str = "confirmed"


#: Cambio de Beds24 a Hostex (feature 067): (caso, canal, en Beds24, en Hostex).
SWITCH: tuple[tuple[str, str, _Side | None, _Side | None], ...] = (
    ("same", "booking", _Side("5000000001", 10, 3, 1_080_000), _Side("5000000001", 10, 3, 1_080_000)),
    ("moved", "airbnb", _Side("HMDEMO0001", 20, 3, 990_000), _Side("HMDEMO0001", 21, 4, 1_320_000)),
    ("cancelled", "booking", _Side("5000000002", 30, 2, 720_000),
     _Side("5000000002", 30, 2, 720_000, "cancelled")),
    # Hostex informa otro tipo de número: solo coinciden las fechas.
    ("by_dates", "airbnb", _Side("HMDEMO0002", 40, 2, 690_000), _Side("900000000000000001", 40, 2, 690_000)),
    ("finished", "booking", _Side("5000000003", -20, 4, 1_440_000), _Side("5000000003", -20, 4, 1_300_000)),
    ("only_new", "airbnb", None, _Side("HMDEMO0003", 50, 2, 700_000)),
    ("only_old", "booking", _Side("5000000004", 60, 2, 740_000), None),
)


def switch_stays(today: date) -> list[dict]:
    """Lo que Hostex devuelve en la prueba del cambio."""
    return [{
        "reservation_code": f"0-{case}", "stay_code": f"0-{case}", "property_id": 1001,
        "channel_id": x.number, "listing_id": "demo",
        "channel_type": "booking.com" if channel == "booking" else channel,
        "status": "cancelled" if x.status == "cancelled" else "accepted",
        "check_in_date": (today + timedelta(days=x.start)).isoformat(),
        "check_out_date": (today + timedelta(days=x.start + x.nights)).isoformat(),
        "guest_name": "Huésped de ejemplo",
        "rates": {"rate": _money(x.amount), "commission": _money(x.amount * 15 // 100)},
    } for case, channel, _, x in SWITCH if x]


def _base(d: date) -> int:
    return 390_000 if d.weekday() in (4, 5) else 330_000


def _save(body: dict, items: str, name: str, saved: dict, scenario: str) -> httpx.Response:
    key = (body.get("channel_type"), body.get("listing_id"))
    if key not in {(c, i) for c, i, _, readonly in _LISTINGS if not readonly}:
        return _fail(404)
    if scenario == "partial" and key[0] == "airbnb":
        return _fail(422)
    for x in body.get(items) or []:
        a, b = date.fromisoformat(x["start_date"]), date.fromisoformat(x["end_date"])
        if type(x[name]) is not int or x[name] <= 0 or a > b:
            return _fail(422)
        if scenario != "slow":  # `slow`: lo acepta, pero al releer sigue el valor anterior
            saved.update({(*key, a + timedelta(days=i)): x[name] for i in range((b - a).days + 1)})
    return _ok()


def _save_dates(body: dict, state: _State) -> httpx.Response:
    days = {date.fromisoformat(d) for d in body.get("dates") or []}
    if state.scenario == "rejected" or body.get("property_ids") != [1001] or not days \
            or min(days) < date.today() or type(body.get("available")) is not bool:
        return _fail(422)
    if state.scenario != "slow":
        state.closed = state.closed - days if body["available"] else state.closed | days
    return _ok()


def _handler(request: httpx.Request, state: _State) -> httpx.Response:
    scenario = state.scenario
    token = request.headers.get("Hostex-Access-Token", "").lower()
    if token in ("vencida", "sin-plan"):
        return _fail(401 if token == "vencida" else 420)
    path = request.url.path.rsplit("/v3/", 1)[-1]
    if path == "properties":
        return _ok(total=1, properties=[{
            "id": 1001, "title": "Apartamento de ejemplo", "address": "Sabaneta, Antioquia",
            "channels": [{"channel_type": c, "listing_id": i,
                          "currency": "USD" if scenario == "currency" and c == "airbnb" else "COP"}
                         for c, i, _, _ in _LISTINGS],
        }])
    if path == "pricing_ratios":
        return _ok(channels=[{"channel_type": c, "listing_id": i, "ratio": ratio, "readonly": ro}
                             for c, i, ratio, ro in _LISTINGS])
    if path == "listings/prices":
        return _save(json.loads(request.content), "prices", "price", state.prices, scenario)
    if path == "listings/restrictions":
        return _save(json.loads(request.content), "restrictions", "min_stay_on_arrival",
                     state.min_stay, scenario)
    if path == "channel_accounts":
        return _ok(total=3, channel_accounts=[
            {"id": 1, "channel_type": "airbnb", "auth_status": "active"},
            {"id": 2, "channel_type": "booking.com", "auth_status": "active"},
            {"id": 3, "channel_type": "vrbo", "auth_status": "active"},
        ])
    if path == "room_types":
        return _ok(total=0, room_types=[])
    if path == "reservations":
        since = request.url.params.get("start_check_out_date", "")
        return _ok(reservations=[r for r in _reservations(state) if r["check_out_date"] >= since])
    if path == "availabilities" and request.method == "POST":
        return _save_dates(json.loads(request.content), state)
    if path == "availabilities":
        busy = state.closed | {date.fromisoformat(r["check_in_date"]) + timedelta(days=i)
                for r in _reservations(state) if r["status"] == "accepted" for i in range(4)
                if date.fromisoformat(r["check_in_date"]) + timedelta(days=i)
                < date.fromisoformat(r["check_out_date"])}
        a = date.fromisoformat(request.url.params["start_date"])
        b = date.fromisoformat(request.url.params["end_date"])
        days = [a + timedelta(days=i) for i in range((b - a).days + 1)]
        return _ok(properties=[{"id": 1001, "availabilities": [
            {"date": d.isoformat(), "available": d not in busy, "remarks": ""} for d in days]}])
    if path == "listings/calendar":
        body = json.loads(request.content)
        a, b = date.fromisoformat(body["start_date"]), date.fromisoformat(body["end_date"])
        days = [a + timedelta(days=i) for i in range((b - a).days + 1)]
        ratios = {(c, i): max(ratio, 100) for c, i, ratio, _ in _LISTINGS}

        def price(x: dict, d: date) -> int:
            key = (x["channel_type"], x["listing_id"])
            return state.prices.get((*key, d), _base(d) * ratios[key] // 100)

        def rules(x: dict, d: date) -> dict:
            key = (x["channel_type"], x["listing_id"], d)
            out = {"min_stay_on_arrival": state.min_stay.get(key, 2 if d.weekday() in (4, 5) else 1)}
            if scenario == "stricter" and key[0] == "booking.com":
                out["min_stay_through"] = 30
            return out

        return _ok(listings=[{
            **x, "calendar": [{
                "date": d.isoformat(), "inventory": 1,
                "price": price(x, d),
                "restrictions": rules(x, d),
            } for d in days],
        } for x in body["listings"]])
    return _fail(404)


def demo_client(scenario: str = "ok", closed: Iterable[date] = (),
                booked: date | None = None, stays: list[dict] | None = None) -> httpx.AsyncClient:
    state = _State(scenario=scenario, closed=set(closed), booked=booked, stays=stays)
    return httpx.AsyncClient(
        transport=httpx.MockTransport(lambda request: _handler(request, state)))
