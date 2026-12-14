"""Tipos compartidos de las herramientas del agente (feature 051: evita importaciones
circulares entre `tools` y `platform_tools`)."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass
class ToolSpec:
    name: str
    description: str
    parameters: dict
    is_write: bool
    # Feature 032: alias y herramientas viejas que siguen funcionando pero no se ofrecen
    # al modelo (confundían: precio único por rango, promociones legacy).
    hidden: bool = False


@dataclass
class Proposal:
    tool: str
    arguments: dict
    preview: dict
    fingerprint: str | None
    summary: str
    reinforced: bool


@dataclass
class ApplyOutcome:
    status: str  # "applied" | "stale" | "failed" (feature 051: no se aplicó; queda cancelada)
    summary: str
    applied_ref: str | None = None
