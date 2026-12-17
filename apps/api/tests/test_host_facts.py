"""Feature 054: memoria del anfitrión y sugerencias con el estilo de sus respuestas anteriores."""

from __future__ import annotations

import json

import pytest

from app.agent import orchestrator, platform_tools
from app.services import host_fact_service as hf
from app.services import messages_service as svc
from tests.test_guest_messages import FakeLLM, FakeMsgs, _seed

pytestmark = pytest.mark.anyio


@pytest.fixture(autouse=True)
def _clear_cache():
    svc._cache.clear()
    yield
    svc._cache.clear()


@pytest.mark.parametrize("text", [
    "La clave del wifi es: Mayorca2024",
    "wifi password Mayorca2024",
    "El código de la cajilla es 4821",
    "Escríbanme al 300 123 4567",
    "Mi correo es host@mail.com",
    "Ubicación https://maps.app/x",
    "ab",
    "x" * 301,
])
def test_rechaza_claves_y_datos_de_contacto(text):
    with pytest.raises(hf.HostFactError):
        hf.clean(text)


@pytest.mark.parametrize("text", [
    "El check-in es desde las 3 pm y el check-out hasta las 11 am",
    "La clave del wifi está pegada en la nevera",
    "Parqueadero cubierto en el sótano 2, torre 1",
    "No se aceptan mascotas",
])
def test_acepta_datos_fijos(text):
    assert hf.clean(text) == text


async def test_crear_editar_borrar_y_no_duplicar(session):
    a = await hf.create(session, "  No se aceptan   mascotas ")
    assert a.text == "No se aceptan mascotas"
    assert (await hf.create(session, "no se aceptan mascotas")).id == a.id
    await hf.update(session, a.id, "Se aceptan mascotas pequeñas")
    assert [f.text for f in await hf.list_facts(session)] == ["Se aceptan mascotas pequeñas"]
    assert "[%d]" % a.id in await hf.prompt_block(session, with_ids=True)
    await hf.delete(session, a.id)
    assert await hf.prompt_block(session) == ""
    with pytest.raises(LookupError):
        await hf.get(session, a.id)


async def test_limite_de_datos(session, monkeypatch):
    monkeypatch.setattr(hf, "MAX_FACTS", 2)
    await hf.create(session, "Dato uno fijo")
    await hf.create(session, "Dato dos fijo")
    with pytest.raises(hf.HostFactError):
        await hf.create(session, "Dato tres fijo")


HISTORY = [
    {"id": 2, "bookingId": "B1", "source": "guest", "read": False, "time": "2026-11-10T09:00:00Z",
     "message": "Hola, ¿tienen parqueadero para el carro?"},
    # respuestas del anfitrión en OTRAS reservas (A2 y D3 son de la cuenta; ZZ9 no)
    {"id": 10, "bookingId": "A2", "source": "host", "read": True, "time": "2026-10-01T09:00:00Z",
     "message": "Hola Carolina! Claro que sí, el parqueadero es cubierto 🚗 Cualquier cosa me avisas. Saludos!"},
    {"id": 11, "bookingId": "D3", "source": "host", "read": True, "time": "2026-10-05T09:00:00Z",
     "message": "Hola! Bienvenidos, la piscina abre de 8 am a 8 pm. Saludos!"},
    {"id": 12, "bookingId": "ZZ9", "source": "host", "read": True, "time": "2026-10-06T09:00:00Z",
     "message": "Mensaje de una reserva que no es de esta cuenta"},
    {"id": 13, "bookingId": "B1", "source": "host", "read": True, "time": "2026-11-09T09:00:00Z",
     "message": "Respuesta del mismo hilo que ya va en la conversación"},
    {"id": 14, "bookingId": "D3", "source": "host", "read": True, "time": "2026-10-07T09:00:00Z",
     "message": "ok"},  # muy corta: no enseña estilo
]


async def test_ejemplos_de_estilo_anonimizados_y_por_parecido(session):
    await _seed(session)
    ex = await svc.style_examples(session, FakeMsgs(HISTORY), "B1", "¿tienen parqueadero?")
    assert len(ex) == 2
    assert "parqueadero" in ex[0]  # el más parecido primero aunque sea más viejo
    joined = " ".join(ex)
    assert "Carolina" not in joined and "[huésped]" in joined
    assert "no es de esta cuenta" not in joined and "mismo hilo" not in joined and "ok" != ex[-1]


async def test_sugerencia_usa_memoria_y_estilo(session):
    await _seed(session)
    await hf.create(session, "El parqueadero es en el sótano 2, sin costo")
    llm = FakeLLM("¡Claro! El parqueadero es en el sótano 2, sin costo. Saludos!")
    s = await svc.suggest(session, FakeMsgs(HISTORY), llm, "B1", model="m")
    prompt = json.loads(llm.prompts[0])[1]["content"]
    assert "DATOS DEL ANFITRIÓN" in prompt and "sótano 2" in prompt
    assert "RESPUESTAS ANTERIORES" in prompt and "piscina abre" in prompt
    assert "Carolina" not in prompt and "Pérez" not in prompt
    assert prompt.index("Conversación:") > prompt.index("RESPUESTAS ANTERIORES")
    assert "sótano 2" in s.text


async def test_sugerencia_sin_memoria_ni_historial_sigue_igual(session):
    await _seed(session)
    llm = FakeLLM("Claro, [respuesta]")
    await svc.suggest(session, FakeMsgs(HISTORY[:1]), llm, "B1", model="m")
    prompt = json.loads(llm.prompts[0])[1]["content"]
    assert "DATOS DEL ANFITRIÓN" not in prompt and "RESPUESTAS ANTERIORES" not in prompt


async def test_chat_propone_guardar_corregir_y_olvidar(session):
    p = await platform_tools.build_proposal(session, "propose_host_fact", {"text": "Check-in desde las 3 pm"})
    assert "¿Confirmas?" in p.summary and p.preview["action"] == "create"
    out = await platform_tools.apply_proposal(session, p.tool, p.arguments)
    assert out.status == "applied"
    fact = (await hf.list_facts(session))[0]
    p = await platform_tools.build_proposal(session, "propose_host_fact",
                                            {"text": "Check-in desde las 2 pm", "fact_id": fact.id})
    assert p.preview["old"] == "Check-in desde las 3 pm"
    await platform_tools.apply_proposal(session, p.tool, p.arguments)
    assert (await hf.list_facts(session))[0].text == "Check-in desde las 2 pm"
    msgs = await orchestrator._build_messages(session, conversation_id=0)
    assert f"[{fact.id}] Check-in desde las 2 pm" in msgs[0]["content"]
    p = await platform_tools.build_proposal(session, "propose_forget_host_fact", {"fact_id": fact.id})
    await platform_tools.apply_proposal(session, p.tool, p.arguments)
    assert await hf.list_facts(session) == []
    with pytest.raises(ValueError):
        await platform_tools.build_proposal(session, "propose_host_fact", {"text": "clave: Abc12345"})
    with pytest.raises(ValueError):
        await platform_tools.build_proposal(session, "propose_forget_host_fact", {"fact_id": 999})


async def test_aislamiento_por_cuenta(session, other_session):
    f = await hf.create(session, "Dato privado de la cuenta 1")
    await session.commit()
    assert await hf.list_facts(other_session) == []
    with pytest.raises(LookupError):
        await hf.get(other_session, f.id)
