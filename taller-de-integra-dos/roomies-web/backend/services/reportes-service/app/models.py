from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

MAX_ID = 9223372036854775807
BusinessId = Annotated[int, Field(strict=True, gt=0, le=MAX_ID)]
ReportType = Literal["Usuario", "Publicacion"]
ReportStatus = Literal["Pendiente", "En_Revision", "Resuelto", "Descartado"]


class ReportInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    categoria: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    descripcion: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    id_usuario_reportado: BusinessId | None = None
    id_publicacion_reportada: BusinessId | None = None

    @field_validator("categoria", "descripcion")
    @classmethod
    def reject_null_byte(cls, value: str) -> str:
        if "\x00" in value:
            raise ValueError("Texto inválido.")
        return value

    @model_validator(mode="after")
    def require_one_target(self):
        if self.id_usuario_reportado is not None or self.id_publicacion_reportada is None:
            raise ValueError("Solo se pueden reportar publicaciones.")
        return self


class Report(BaseModel):
    id_reporte: int
    tipo: ReportType
    id_usuario_reportado: int | None
    id_publicacion_reportada: int | None
    categoria: str
    descripcion: str
    estado: ReportStatus
    fecha: datetime


class ReportPage(BaseModel):
    items: list[Report]
    siguiente_cursor: str | None


class ReviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    estado: ReportStatus
    nota_interna: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)] | None = None

    @field_validator("nota_interna")
    @classmethod
    def reject_null_byte(cls, value):
        if value is not None and "\x00" in value:
            raise ValueError("Nota inválida.")
        return value

    @model_validator(mode="after")
    def final_decision_requires_reason(self):
        if self.estado in {"Resuelto","Descartado"} and not self.nota_interna:
            raise ValueError("Explica la medida tomada o el motivo de descarte.")
        return self


class AdminReport(Report):
    id_denunciante: int
    nombre_denunciante: str | None = None
    nombre_objetivo: str | None = None


class AdminReportPage(BaseModel):
    items: list[AdminReport]
    siguiente_cursor: str | None


class ReviewEntry(BaseModel):
    id_actuacion: int
    id_administrador: int
    estado_anterior: ReportStatus
    estado_nuevo: ReportStatus
    nota_interna: str | None
    fecha: datetime
    nombre_administrador: str | None = None


class AdminReportDetail(AdminReport):
    historial: list[ReviewEntry]
    contexto: dict | None = None
