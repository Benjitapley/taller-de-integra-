"""Adaptadores compatibles con las rutas actuales de conexiones."""
from typing import Annotated, Literal
from uuid import UUID
from fastapi import HTTPException,APIRouter,Depends,Header,Query,Response,Path
from pydantic import BaseModel,ConfigDict,Field,field_validator
from app.application.service import Connections
from app.infrastructure.repository import PostgresConnections
from app.infrastructure.clients import HttpProfiles,HttpPublications
from backend.service_runtime.security import access_token,bearer,confirmed_actor,admin_actor
from backend.service_runtime.reporting_security import verify_report_service
from backend.service_runtime.contracts import RuleViolation

router=APIRouter(prefix="/conexiones")
internal_router = APIRouter(prefix="/internal/conexiones")


@internal_router.get("/relacion")
def accepted_relationship(
    a: Annotated[int, Query(gt=0, le=9223372036854775807)],
    b: Annotated[int, Query(gt=0, le=9223372036854775807)],
    authorization: Annotated[str | None, Header()] = None,
):
    verify_report_service(authorization, "match-conexion", "REPORTES_MATCH_JWT_KEY")
    return {"existio": PostgresConnections().ever_accepted(a, b)}


def service(): return Connections(PostgresConnections(),HttpProfiles())


class Create(BaseModel):
    model_config=ConfigDict(extra="forbid")
    id_receptor_FK:int=Field(gt=0)
    id_solicitante_FK:int|None=Field(default=None,gt=0)


class Respond(BaseModel):
    model_config=ConfigDict(extra="forbid")
    estado:Literal["Aceptada","Rechazada"]

class DirectMessage(BaseModel):
    model_config=ConfigDict(extra="forbid",str_strip_whitespace=True)
    contenido: str=Field(min_length=1,max_length=2000,pattern=r"[^\x00]+")
    id_cliente: UUID

    @field_validator("contenido")
    @classmethod
    def valid_message(cls, value):
        if "\x00" in value or not value.strip():
            raise ValueError("Mensaje inválido")
        return value

@router.get("/{id}/mensajes")
def messages(id:Annotated[int,Path(gt=0,le=9223372036854775807)], antes: int|None=Query(None,gt=0), identity=Depends(confirmed_actor), app=Depends(service)):
    return app.repository.messages(id,identity.user_id,antes)

@router.post("/{id}/mensajes",status_code=201)
def direct_message(id:Annotated[int,Path(gt=0,le=9223372036854775807)],data:DirectMessage,identity=Depends(confirmed_actor),app=Depends(service)):
    return app.repository.send_message(id,identity.user_id,identity.display_name or "Contacto",data.contenido,data.id_cliente)


@router.post("/",status_code=201)
def send(data:Create,identity=Depends(confirmed_actor),app=Depends(service)):
    return app.send(identity.user_id,data.id_receptor_FK,data.id_solicitante_FK)


@router.put("/{id}")
def respond(id:int,data:Respond,identity=Depends(confirmed_actor),app=Depends(service)):
    return app.respond(identity.user_id,id,data.estado)


@router.delete("/{id}",status_code=204)
def delete(id:int,identity=Depends(confirmed_actor),app=Depends(service)):
    app.delete(identity.user_id,id)
    return Response(status_code=204)


@router.get("/recibidas")
def received(identity=Depends(confirmed_actor),app=Depends(service)):
    return app.own(identity.user_id,"recibidas")


@router.get("/recibidas/{user_id}")
def received_compat(user_id:int,identity=Depends(confirmed_actor),app=Depends(service)):
    return app.own(identity.user_id,"recibidas",user_id)


@router.get("/enviadas")
def sent(identity=Depends(confirmed_actor),app=Depends(service)):
    return app.own(identity.user_id,"enviadas")


@router.get("/aceptadas")
def accepted(identity=Depends(confirmed_actor),app=Depends(service)):
    return app.own(identity.user_id,"aceptadas")


@router.get("/usuarios/buscar")
def search(presupuesto_max:int|None=Query(None,ge=0,le=2147483647),zona:str|None=Query(None,max_length=250),ocupacion:str|None=Query(None,max_length=100),app=Depends(service)):
    return app.profiles.search({k:v for k,v in {"presupuesto_max":presupuesto_max,"zona":zona,"ocupacion":ocupacion}.items() if v is not None})


@router.get("/usuarios/otros")
def discover_people(
    response: Response,
    token=Depends(access_token),
    id_region: int = Query(9,ge=1,le=2147483647),
    id_comuna: int | None = Query(None,ge=1,le=2147483647),
    consulta: str | None = Query(None,max_length=250),
    comuna: str | None = Query(None,max_length=250),
    edad_min: int | None = Query(None,ge=18,le=120),
    edad_max: int | None = Query(None,ge=18,le=120),
    presupuesto_max: int | None = Query(None, ge=0, le=2147483647),
    zona: str | None = Query(None, max_length=250),
    ocupacion: str | None = Query(None, max_length=100),
    identity=Depends(confirmed_actor),
    app=Depends(service),
):
    if id_region != 9:
        raise HTTPException(422, "Selecciona la región de La Araucanía.")
    filters = {
        key: value
        for key, value in {"id_region":id_region,"id_comuna":id_comuna,"consulta":consulta,"comuna":comuna,"edad_min":edad_min,"edad_max":edad_max,"presupuesto_max": presupuesto_max, "zona": zona, "ocupacion": ocupacion}.items()
        if value is not None
    }
    response.headers["Cache-Control"] = "no-store"
    return app.profiles.search({**filters, "excluir_id": identity.user_id}, token=token)


@router.get("/usuarios/{id}")
def public_profile(id: int, response: Response, authorization: Annotated[str | None, Header()] = None, credentials=Depends(bearer), app=Depends(service)):
    token = access_token(credentials) if authorization is not None else None
    response.headers["Cache-Control"] = "no-store"
    profiles = app.profiles.search({"ids": str(id)}, token=token)
    if not profiles: raise RuleViolation("Usuario no encontrado.",404)
    return profiles[0]


@router.get("/publicaciones/buscar")
def publications(consulta:str|None=Query(None,max_length=250),tipo:Literal["casa","departamento","habitacion"]|None=None,mascotas:Literal["si","no"]|None=None):
    return HttpPublications().search({k:v for k,v in {"consulta":consulta,"tipo_vivienda":tipo,"mascota":mascotas}.items() if v is not None})


@router.get("/internal/v1/resumen")
def summary(_=Depends(admin_actor),app=Depends(service)):
    return {"conexiones":app.repository.count()}
