"""Hostex de mentira para el ambiente de pruebas (feature 063).

Ese ambiente nunca lee nada real, así que el lector de Hostex recibe aquí respuestas inventadas
con la forma de la documentación. Se prueba el adaptador de verdad; solo cambia el transporte.
Las claves `vencida` y `sin-plan` simulan los dos rechazos que el anfitrión puede encontrar.
"""

from __future__ import annotations

import json
from datetime import date, timedelta

import httpx

DEMO_TOKEN = "demo"


def _ok(**data) -> httpx.Response:
    return httpx.Response(200, json={"request_id": "DEMO", "error_code": 200, "error_msg": "Done.",
                                     "data": data})


def _money(amount: int, currency: str = "COP") -> dict:
    return {"currency": currency, "amount": amount}


def _reservations() -> list[dict]:
    today = date.today()

    def stay(n: int, channel: str, start: int, nights: int, amount: int, fee: int,
             status: str = "accepted") -> dict:
        a = today + timedelta(days=start)
        return {
            "reservation_code": f"0-DEMO{n}", "stay_code": f"0-DEMO{n}", "property_id": 1001,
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
    ]


def _handler(request: httpx.Request) -> httpx.Response:
    token = request.headers.get("Hostex-Access-Token", "").lower()
    if token in ("vencida", "sin-plan"):
        code = 401 if token == "vencida" else 420
        return httpx.Response(200, json={"request_id": "DEMO", "error_code": code,
                                         "error_msg": "demo"})
    path = request.url.path.rsplit("/v3/", 1)[-1]
    if path == "properties":
        return _ok(total=1, properties=[{
            "id": 1001, "title": "Apartamento de ejemplo", "address": "Sabaneta, Antioquia",
            "channels": [
                {"channel_type": "airbnb", "listing_id": "demo-airbnb", "currency": "COP"},
                {"channel_type": "booking.com", "listing_id": "demo-booking", "currency": "COP"},
            ],
        }])
    if path == "channel_accounts":
        return _ok(total=2, channel_accounts=[
            {"id": 1, "channel_type": "airbnb", "auth_status": "active"},
            {"id": 2, "channel_type": "booking.com", "auth_status": "active"},
        ])
    if path == "room_types":
        return _ok(total=0, room_types=[])
    if path == "reservations":
        return _ok(reservations=_reservations())
    if path == "availabilities":
        busy = {date.fromisoformat(r["check_in_date"]) + timedelta(days=i)
                for r in _reservations() if r["status"] == "accepted" for i in range(4)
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
        return _ok(listings=[{
            **x, "calendar": [{
                "date": d.isoformat(), "inventory": 1,
                "price": (390_000 if d.weekday() in (4, 5) else 330_000)
                + (20_000 if x["channel_type"] == "airbnb" else 0),
                "restrictions": {"min_stay_on_arrival": 2 if d.weekday() in (4, 5) else 1},
            } for d in days],
        } for x in body["listings"]])
    return httpx.Response(200, json={"request_id": "DEMO", "error_code": 404, "error_msg": "demo"})


def demo_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(_handler))
