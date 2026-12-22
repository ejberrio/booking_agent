"""Feature 055: páginas de eventos que agrega cada anfitrión (sin fuentes fijas en el código)."""

from __future__ import annotations

import json
from datetime import date, timedelta

import httpx
import pytest
from sqlalchemy import select

from app.llm.client import LLMResponse
from app.models.enums import Relevance
from app.models.market import Event
from app.models.property import Property
from app.services import custom_event_source_service as svc

pytestmark = pytest.mark.anyio

TODAY = date(2026, 12, 18)
PAGE = ("<html><head><script>var x={\"date\":\"2027-02-11T02:00:00Z\"}</script></head><body>"
        "<h2>Próximos eventos</h2> Ver evento 04 DE FEB DE 2027 Pitbull i´m back "
        "Ver evento 10 DE FEB DE 2027 Alejandro Sanz: ¿Y ahora qué? </body></html>")
LD = ('<html><script type="application/ld+json">' + json.dumps({
    "@context": "https://schema.org", "@type": "MusicEvent", "name": "Laura Pausini",
    "startDate": "2027-03-07T20:00:00-05:00", "location": {"name": "DAVIarena"},
}) + "</script></html>")


class FakeLLM:
    def __init__(self, items):
        self.items, self.calls = items, 0

    async def chat(self, *, messages, tools, model):
        self.calls += 1
        assert "Pitbull" in messages[1]["content"] and "<script" not in messages[1]["content"]
        return LLMResponse(content=json.dumps(self.items))


ITEMS = [
    {"name": "Pitbull i´m back", "start_date": "2027-02-04", "kind": "concert",
     "relevance": "high", "location": "DAVIarena"},
    {"name": "Feria del barrio", "start_date": "2027-02-10", "kind": "fair",
     "relevance": "high", "location": "Parque principal"},
    {"name": "Evento pasado", "start_date": "2026-11-01", "kind": "concert"},
]


async def public(host):
    return {"daviarena.com": ["104.21.1.1"], "www.daviarena.com": ["104.21.1.1"],
            "interna.example.com": ["10.0.0.5"], "meta.example.com": ["169.254.169.254"],
            "redir.example.com": ["93.184.216.34"]}.get(host, ["93.184.216.34"])


def transport(pages: dict[str, tuple[int, str, dict]], seen: list | None = None):
    def handler(req: httpx.Request) -> httpx.Response:
        url = str(req.url)
        if seen is not None:
            seen.append(url)
        if url.endswith("/robots.txt"):
            body = pages.get("robots", (200, "User-Agent: *\nAllow: /\nDisallow: /api/", {}))
            return httpx.Response(body[0], text=body[1])
        code, text, headers = pages.get(url, (404, "", {}))
        return httpx.Response(code, text=text, headers=headers)
    return httpx.MockTransport(handler)


async def _prop(session, city="Sabaneta"):
    session.add(Property(name="Apto", city=city, external_ref="x1"))
    await session.flush()


@pytest.mark.parametrize("raw,expected", [
    ("www.daviarena.com", "https://www.daviarena.com"),
    ("http://DaviArena.com/eventos#top", "https://daviarena.com/eventos"),
    ("https://www.daviarena.com/", "https://www.daviarena.com/"),
])
def test_normaliza_direcciones(raw, expected):
    assert svc.normalize_url(raw) == expected


@pytest.mark.parametrize("raw", [
    "", "ftp://x.com", "https://127.0.0.1/", "https://10.0.0.1/a", "https://[::1]/",
    "https://localhost/", "https://user:pw@x.com/", "https://x.com:8080/", "https://intranet/",
    "https://api.internal/", "https://x.com/" + "a" * 600,
])
def test_rechaza_direcciones_no_publicas(raw):
    with pytest.raises(svc.SourceError):
        svc.normalize_url(raw)


@pytest.mark.parametrize("ip", ["127.0.0.1", "10.1.2.3", "192.168.1.1", "169.254.169.254",
                                "::1", "fd00::1", "100.64.0.1", "0.0.0.0"])
async def test_rechaza_ip_internas(ip):
    async def resolver(host):
        return ["8.8.8.8", ip]
    with pytest.raises(svc.SourceError):
        await svc.check_public_host("x.com", resolver)


async def test_lee_texto_con_ia_guarda_y_no_repite_si_no_cambia(session):
    await _prop(session)
    src = await svc.create(session, "https://www.daviarena.com/", "DAVIarena")
    llm = FakeLLM(ITEMS)
    f = svc.SafeFetcher(transport({"https://www.daviarena.com/": (200, PAGE, {})}), public)
    await svc.read_source(session, src, llm=llm, fetcher=f, today=TODAY)
    assert (src.last_status, src.last_count, llm.calls) == ("ok", 2, 1)
    evs = {e.name: e for e in (await session.execute(select(Event))).scalars()}
    assert set(evs) == {"Pitbull i´m back", "Feria del barrio"}
    # Recinto conocido → municipio y aforo (alta); lo demás nunca pasa de "media".
    assert (evs["Pitbull i´m back"].city, evs["Pitbull i´m back"].relevance) == ("sabaneta", Relevance.high)
    assert evs["Feria del barrio"].relevance == Relevance.medium
    assert evs["Pitbull i´m back"].source_url == "https://www.daviarena.com/"
    # Misma página otra vez: no se gasta IA ni se duplica.
    await svc.read_source(session, src, llm=llm, fetcher=f, today=TODAY)
    assert (llm.calls, src.last_count) == (1, 2)
    assert len((await session.execute(select(Event))).scalars().all()) == 2
    await f.aclose()


async def test_datos_estructurados_sin_ia(session):
    await _prop(session)
    src = await svc.create(session, "https://agenda.example.com/")
    llm = FakeLLM([])
    f = svc.SafeFetcher(transport({"https://agenda.example.com/": (200, LD, {})}), public)
    await svc.read_source(session, src, llm=llm, fetcher=f, today=TODAY)
    assert (src.last_status, src.last_count, llm.calls) == ("ok", 1, 0)
    await f.aclose()


async def test_se_une_con_el_mismo_evento_de_la_boletera(session):
    from app.services import event_service
    from app.models.enums import EventKind

    await _prop(session)
    await event_service.upsert_event(
        session, name="Pitbull · I’m Back Tour · Medellín", start_date=date(2027, 2, 4),
        kind=EventKind.concert, relevance=Relevance.high, location="DAVIarena",
        source_url="https://tuboleta.com/x", city="sabaneta")
    src = await svc.create(session, "https://www.daviarena.com/")
    f = svc.SafeFetcher(transport({"https://www.daviarena.com/": (200, PAGE, {})}), public)
    await svc.read_source(session, src, llm=FakeLLM(ITEMS[:1]), fetcher=f, today=TODAY)
    rows = (await session.execute(select(Event))).scalars().all()
    assert [e.source_url for e in rows] == ["https://tuboleta.com/x"]
    await f.aclose()


async def test_robots_bloqueo_y_errores(session):
    await _prop(session)
    a = await svc.create(session, "https://www.daviarena.com/api/eventos")
    b = await svc.create(session, "https://cerrado.example.com/")
    c = await svc.create(session, "https://interna.example.com/")
    d = await svc.create(session, "https://redir.example.com/")
    pages = {
        "https://cerrado.example.com/": (403, "no", {}),
        "https://redir.example.com/": (302, "", {"location": "https://meta.example.com/latest"}),
    }
    seen: list[str] = []
    f = svc.SafeFetcher(transport(pages, seen), public)
    llm = FakeLLM([])
    for s in (a, b, c, d):
        await svc.read_source(session, s, llm=llm, fetcher=f, today=TODAY)
    assert [s.last_status for s in (a, b, c, d)] == ["blocked", "blocked", "error", "error"]
    assert not any("interna" in u or "meta.example" in u for u in seen)  # nunca se pidieron
    assert llm.calls == 0
    await f.aclose()


async def test_limite_duplicados_y_espera_para_releer(session):
    first = await svc.create(session, "daviarena.com")
    assert (await svc.create(session, "https://DAVIARENA.com")).id == first.id
    for i in range(svc.MAX_SOURCES - 1):
        await svc.create(session, f"https://p{i}.example.com/")
    with pytest.raises(svc.SourceError):
        await svc.create(session, "https://otra.example.com/")
    assert svc.can_read_now(first) and svc.is_due(first)
    from app.models.mixins import _now
    first.last_read_at = _now()
    assert not svc.can_read_now(first) and not svc.is_due(first)
    first.last_read_at = _now() - timedelta(days=8)
    assert svc.is_due(first)
    # 055b: una lectura buena espera una semana; una fallida se reintenta al día siguiente.
    first.last_read_at = _now() - timedelta(days=1)
    first.last_status = "ok"
    assert not svc.is_due(first)
    first.last_status = "error"
    assert svc.is_due(first)


async def test_refresh_account_solo_las_pendientes(session):
    await _prop(session)
    a = await svc.create(session, "https://www.daviarena.com/")
    b = await svc.create(session, "https://agenda.example.com/")
    from app.models.mixins import _now
    b.last_read_at, b.last_status = _now() - timedelta(days=1), "ok"
    rep = await svc.refresh_account(
        session, llm=FakeLLM(ITEMS), today=TODAY,
        transport=transport({"https://www.daviarena.com/": (200, PAGE, {})}), resolver=public)
    assert rep == {"ok": 1} and a.last_status == "ok" and b.last_status == "ok"


async def test_aislamiento_por_cuenta(session, other_session):
    s = await svc.create(session, "https://www.daviarena.com/")
    await session.commit()
    assert await svc.list_sources(other_session) == []
    with pytest.raises(LookupError):
        await svc.get(other_session, s.id)


class BrokenLLM:
    calls = 0

    async def chat(self, *, messages, tools, model):
        self.calls += 1
        raise RuntimeError("sin saldo")


async def test_si_la_ia_falla_queda_error_y_se_reintenta(session):
    """055b: un fallo de la IA no rompe el alta; la página queda guardada con estado de error."""
    await _prop(session)
    src = await svc.create(session, "https://www.daviarena.com/", "DAVIarena")
    f = svc.SafeFetcher(transport({"https://www.daviarena.com/": (200, PAGE, {})}), public)
    broken = BrokenLLM()
    await svc.read_source(session, src, llm=broken, fetcher=f, today=TODAY)
    assert (src.last_status, src.last_count, src.content_hash, broken.calls) == ("error", 0, None, 1)
    assert src.last_read_at is not None
    # Con la IA de vuelta, la misma página sí se lee (el hash no quedó guardado).
    llm = FakeLLM(ITEMS)
    await svc.read_source(session, src, llm=llm, fetcher=f, today=TODAY)
    assert (src.last_status, src.last_count, llm.calls) == ("ok", 2, 1)
    await f.aclose()
