"""Adaptadores HTTP locales; reglas y SQL permanecen fuera de los routers."""
import json
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID
from fastapi.encoders import jsonable_encoder
from fastapi import APIRouter,Depends,Request,HTTPException,Query,Header,Path
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials
from backend.service_runtime.reporting_security import verify_report_service, verify_service_token
from pydantic import BaseModel,ConfigDict,Field,field_validator
from app.application.service import Publications
from app.application.admissions import Admissions
from app.domain.publications import available
from app.infrastructure.repository import PostgresPublications
from app.infrastructure.clients import UnavailableOccupancy, HttpOwners
from backend.service_runtime.security import access_token, actor, admin_actor, bearer, confirmed_actor
from app.infrastructure.storage import publication_image_storage, MAX_IMAGE_BYTES
from app.api.schemas import Publication, PublicationDetail, PublicationSaved, PublicationPage, OwnedPublicationPage, Region, Commune, MULTIPART, EDIT_MULTIPART
from backend.service_runtime.contracts import DependencyUnavailable

router=APIRouter()

def service():
    return Publications(PostgresPublications(),UnavailableOccupancy(),publication_image_storage(),HttpOwners())

class ModerationInput(BaseModel):
    model_config=ConfigDict(extra="forbid",str_strip_whitespace=True)
    oculta: bool=Field(strict=True)
    oculta_esperada: bool=Field(strict=True)
    motivo: str=Field(min_length=1,max_length=1000)
    id_reporte: int|None=Field(default=None,gt=0,le=9223372036854775807,strict=True)

    @field_validator("motivo")
    @classmethod
    def valid_reason(cls,value):
        if not value.strip() or "\x00" in value: raise ValueError("Indica un motivo válido.")
        return value

@router.get("/internal/reportes/publicaciones")
def report_context(ids:str|None=Query(None,max_length=2100),consulta:str|None=Query(None,max_length=200),app=Depends(service),authorization:Annotated[str|None,Header()]=None):
    verify_report_service(authorization,"listado-applications","REPORTES_LISTADO_JWT_KEY")
    parsed=None
    if ids is not None:
        try:
            parsed=[int(value) for value in ids.split(',')]
            if not 1<=len(parsed)<=100 or any(not 0<value<=9223372036854775807 for value in parsed): raise ValueError()
        except ValueError: raise HTTPException(422,"Identificadores inválidos.") from None
    if parsed is None and (not consulta or not consulta.strip() or "\x00" in consulta): raise HTTPException(422,"Indica la búsqueda.")
    return {"items":app.repository.moderation_contexts(parsed,consulta)}

@router.get("/api/admin/publicaciones/{id}/moderacion")
def moderation_detail(id:Annotated[int,Path(gt=0,le=9223372036854775807)],identity=Depends(admin_actor),app=Depends(service)):
    rows=app.repository.moderation_contexts([id])
    if not rows:raise HTTPException(404,"Publicación no encontrada.")
    return rows[0]

@router.patch("/api/admin/publicaciones/{id}/moderacion")
def moderate_publication(id:Annotated[int,Path(gt=0,le=9223372036854775807)],data:ModerationInput,idempotency_key:Annotated[UUID,Header()],identity=Depends(admin_actor),app=Depends(service)):
    return app.repository.moderate(id,identity.user_id,data,idempotency_key)

def check_public_visibility(row,credentials):
    if not row.get("oculta_por_moderacion"):return
    if credentials is not None:
        try:
            identity=actor(access_token(credentials))
            if identity.user_id==row['id_usuario'] or identity.administrator:return
        except HTTPException:pass
    raise HTTPException(404,"Publicación no disponible.")


class PostulationCreate(BaseModel):
    model_config=ConfigDict(extra="forbid")
    motivo_postulante:str=Field(default="",strict=True,max_length=1000)

    @field_validator("motivo_postulante")
    @classmethod
    def motive_required(cls,value):
        value=value.strip()
        if not value or "\x00" in value:
            raise ValueError("El motivo es obligatorio.")
        return value



def owner_summaries(app, rows):
    if app.owners is None:
        return {}
    ids = sorted({row["id_usuario"] for row in rows if row.get("id_usuario") is not None})
    try:
        return app.owners.summaries(ids)
    except DependencyUnavailable:
        return {}


def dto(row, occupancy, authors=None):
    def location(key):
        identifier, name = row.get(f"id_{key}"), row.get(f"nombre_{key}")
        return {"id": identifier, "nombre": name} if identifier is not None and name is not None else None
    try: slots=available(row,occupancy)
    except DependencyUnavailable: slots=None
    return {"id_publicacion":row["id_publicacion"],"id":row["id_publicacion"],"titulo":row["titulo"],"tipo":row["tipo"],"descripcion":row["descripcion"],
            "precio":int(row["precio"]),"ubicacion":row["ubicacion"],"estado":row["estado"],
            "cupos_totales":row["cupos_totales"],"cupos":row["cupos_totales"],"cupos_disponibles":slots,
            "tipo_vivienda":row["tipo_vivienda"],"categoria":row["categoria"],"mascota":row["mascota"],
            "permitir_comentarios":row["permitir_comentarios"],"imagen":row.get("imagen"),"fecha_publicacion":row["fecha_publicacion"],
            "id_region":row.get("id_region"),"id_comuna":row.get("id_comuna"),"reglas":row.get("reglas",[]),"imagenes":row.get("imagenes",[]),
            "region":location("region"), "comuna":location("comuna"), "autor":(authors or {}).get(row.get("id_usuario"))}


def saved_dto(app, row):
    return dto(row, app.occupancy, owner_summaries(app, [row]))


@router.get("/api/publicaciones",response_model=PublicationPage)
@router.get("/api/publicaciones/buscar",response_model=PublicationPage,deprecated=True)
def catalog(consulta: str|None=Query(None,max_length=250),precio_min:Decimal|None=Query(None,ge=0),precio_max:Decimal|None=Query(None,ge=0),
            cupos_min:int|None=Query(None,ge=1,le=2147483647),cupos_disponibles:int|None=Query(None,ge=1,le=2147483647),tipo_vivienda:Literal["casa","departamento","habitacion"]|None=None,
            mascota:Literal["si","no"]|None=None,categoria:Literal["busco","ofrezco"]|None=None,
            tipo:Literal["casa","departamento","habitacion"]|None=None,mascotas:Literal["si","no"]|None=None,
            personas:Literal["1","2","3"]|None=None,id_region:int|None=Query(None,ge=1),id_comuna:int|None=Query(None,ge=1),
            limite:int=Query(20,ge=1,le=100),cursor:str|None=Query(None,max_length=1024),offset:int|None=Query(None,ge=0),app=Depends(service)):
    if offset is not None:
        raise HTTPException(422,"Usa cursor para paginar publicaciones.")
    if cupos_disponibles is not None and (cupos_min is not None or personas is not None):
        raise HTTPException(422,"No combines cupos_disponibles con cupos_min o personas.")
    if precio_min is not None and precio_max is not None and precio_min>precio_max:
        raise HTTPException(422,"Rango de precios inválido.")
    if id_comuna is not None and id_region is not None:
        app.repository.validate_location(id_region,id_comuna)
    if (tipo and tipo_vivienda and tipo!=tipo_vivienda) or (mascotas and mascota and mascotas!=mascota):
        raise HTTPException(422,"Filtros incompatibles.")
    if consulta and "\x00" in consulta:
        raise HTTPException(422,"Consulta inválida.")
    for price in (precio_min, precio_max):
        if price is not None and (not price.is_finite() or price != price.to_integral_value() or price > 10000000):
            raise HTTPException(422,"El precio debe ser un entero CLP entre 0 y 10000000.")
    filters={"consulta":consulta,"precio_min":precio_min,"precio_max":precio_max,"cupos_min":cupos_min or (int(personas) if personas else None),"cupos_disponibles":cupos_disponibles,"tipo_vivienda":tipo_vivienda or tipo,"mascota":mascota or mascotas,"categoria":categoria,"id_region":id_region,"id_comuna":id_comuna,"limite":limite,"cursor":cursor}
    page=app.list(filters)
    authors = owner_summaries(app, page["items"])
    return {**page,"items":[dto(row, app.occupancy, authors) for row in page["items"]]}


@router.get("/api/mis-publicaciones",response_model=OwnedPublicationPage,deprecated=True)
@router.get("/api/publicaciones/mias",response_model=OwnedPublicationPage)
def mine(limite:int=Query(20,ge=1,le=100),cursor:str|None=Query(None,max_length=1024),
         estado:Literal["Disponible","Activa","Cerrada"]|None=None,identity=Depends(confirmed_actor),app=Depends(service)):
    filters = {"limite": limite, "cursor": cursor}
    if estado is not None:
        filters["estado"] = estado
    page = app.list(filters, identity.user_id)
    authors = owner_summaries(app, page["items"])
    return {**page, "items":[{**dto(row, app.occupancy, authors), "id_arriendo": row.get("id_arriendo"), "oculta_por_moderacion": bool(row.get("oculta_por_moderacion"))}
                            for row in page["items"]]}


@router.get("/api/regiones",response_model=list[Region])
def regions(app=Depends(service)):
    return app.repository.regions()


@router.get("/api/regiones/{id}/comunas",response_model=list[Commune])
def communes(id:int,app=Depends(service)):
    return app.repository.communes(id)


@router.get("/local/v1/publicaciones/resumen")
@router.get("/api/v1/publicaciones/resumen")
def my_count(identity=Depends(confirmed_actor),app=Depends(service)):
    return {"total_publicaciones":app.repository.count(identity.user_id)}


@router.get("/api/publicaciones/{id}", response_model=PublicationDetail,
            response_model_exclude_unset=True, openapi_extra={"security": [{}]})
def detail(id: int, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)] = None,
           app=Depends(service)):
    row = app.get(id)
    check_public_visibility(row,credentials)
    publication = {**saved_dto(app, row), "reglas_arrendador": row.get("reglas", [])}
    if credentials is None:
        return publication
    try:
        identity = actor(access_token(credentials))
    except HTTPException:
        return publication
    publication["mi_postulacion"] = app.repository.viewer_application(id, identity.user_id)
    if identity.user_id == row["id_usuario"]:
        publication["id_arriendo"] = app.repository.publication_rental(id)
    return publication


@router.get(
    "/api/publicaciones/{id}/detalle",
    response_model=PublicationDetail,
    response_model_exclude_unset=True,
    deprecated=True,
    summary="Detail",
    operation_id="detail_api_publicaciones__id__detalle_get",
    openapi_extra={"security": [{}]},
)
def detail_alias(
    id: int,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    app=Depends(service),
):
    row = app.get(id)
    check_public_visibility(row,credentials)
    publication = {**saved_dto(app, row), "reglas_arrendador": row.get("reglas", [])}
    if credentials is not None:
        try:
            confirmed_actor(actor(access_token(credentials)))
        except HTTPException:
            return publication
        publication["id_propietario"] = row["id_usuario"]
    return publication


@router.get("/internal/publicaciones/{id}")
def publication_for_report(
    id: Annotated[int, Path(gt=0, le=9223372036854775807)],
    app=Depends(service),
    authorization: Annotated[str | None, Header()] = None,
):
    verify_report_service(authorization, "listado-applications", "REPORTES_LISTADO_JWT_KEY")
    row = app.repository.report_target(id)
    if row is None:
        return JSONResponse({"codigo": "PUBLICACION_NO_ENCONTRADA"}, status_code=404)
    return row


@router.get("/api/publicaciones/{id}/cupos")
def slots(id:int,app=Depends(service),credentials:HTTPAuthorizationCredentials|None=Depends(bearer)):
    row=app.get(id)
    check_public_visibility(row,credentials)
    return {"id":id,"estado":row["estado"],"cupos_totales":row["cupos_totales"],"cupos_disponibles":available(row,app.occupancy)}


class OccupancyUpdate(BaseModel):
    finalizado:bool=Field(default=False,strict=True)
    model_config=ConfigDict(extra="forbid")
    ocupacion:int=Field(strict=True,ge=0,le=2147483647)
    version_ocupacion:int=Field(strict=True,ge=0,le=9223372036854775807)


class ReservationRequest(BaseModel):
    model_config=ConfigDict(extra="forbid")
    id_operacion:UUID
    id_postulacion:int=Field(strict=True,gt=0,le=9223372036854775807)
    id_publicacion:int=Field(strict=True,gt=0,le=9223372036854775807)
    id_usuario:int=Field(strict=True,gt=0,le=9223372036854775807)
    version_capacidad:int=Field(strict=True,gt=0,le=9223372036854775807)


class ReservationProjection(BaseModel):
    model_config=ConfigDict(extra="forbid")
    id_arriendo:int=Field(strict=True,gt=0,le=9223372036854775807)
    ocupacion:int=Field(strict=True,ge=0,le=2147483647)
    version_ocupacion:int=Field(strict=True,gt=0,le=9223372036854775807)


def internal_service(authorization: str | None = Header(None)):
    verify_service_token(authorization, "convivencia-mensajeria", "listado-applications", "CONVIVENCIA_LISTADO_JWT_KEY")


@router.put("/internal/publicaciones/{id}/ocupacion",dependencies=[Depends(internal_service)])
def occupancy_update(id: int, data: OccupancyUpdate, idempotency_key: UUID = Header(), app=Depends(service)):
    return dto(app.occupancy_update(id, data.ocupacion, data.version_ocupacion, data.finalizado, key=idempotency_key), app.occupancy)


@router.get("/internal/convivencia/publicaciones/{id}",dependencies=[Depends(internal_service)])
def publication_for_convivencia(id: int, app=Depends(service)):
    row = app.repository.report_target(id)
    if row is None:
        raise HTTPException(404, "Publicación no encontrada.")
    return row


@router.put("/internal/convivencia/publicaciones/{id}/ocupacion",dependencies=[Depends(internal_service)])
def expulsion_occupancy(id: int, data: ReservationProjection, idempotency_key: UUID = Header(), app=Depends(service)):
    app.occupancy_update(id, data.ocupacion, data.version_ocupacion, data.ocupacion == 0,
                         key=idempotency_key, rental=data.id_arriendo)
    return {"actualizado": True}


@router.post("/internal/publicaciones/{id}/reservas",dependencies=[Depends(internal_service)])
def reserve(id:int,data:ReservationRequest,idempotency_key:str=Header(),app=Depends(service)):
    return Admissions(app).reserve(id,idempotency_key,data.model_dump(mode="json"))


@router.put("/internal/publicaciones/{id}/reservas/{reservation}/confirmacion",dependencies=[Depends(internal_service)])
def confirm_reservation(id:int,reservation:UUID,data:ReservationProjection,idempotency_key:str=Header(),app=Depends(service)):
    return Admissions(app).reservation_update(id,idempotency_key,reservation,data.model_dump())


@router.delete("/internal/publicaciones/{id}/reservas/{reservation}",dependencies=[Depends(internal_service)])
def release_reservation(id:int,reservation:UUID,idempotency_key:str=Header(),app=Depends(service)):
    return Admissions(app).reservation_update(id,idempotency_key,reservation)


async def publication_form(request):
    try:
        form=await request.form(max_files=5,max_fields=18,max_part_size=100_000)
    except StarletteHTTPException as error:
        raise HTTPException(422,"Multipart inválido o exceso de imágenes/campos.") from error
    try:
        allowed={"titulo","descripcion","ubicacion","precio","tipo","categoria","tipo_vivienda","mascota","cupos_totales","permitir_comentarios","id_region","id_comuna","reglas","reglas_arrendador","imagen","imagenes","imagenes_conservar"}
        if set(form)-allowed or any(len(form.getlist(k))!=1 for k in form if k!="imagenes") or ("imagen" in form and "imagenes" in form) or ("reglas" in form and "reglas_arrendador" in form):
            raise HTTPException(422,"Campos no permitidos o repetidos.")
        data={k:v for k,v in form.items() if k not in {"imagen","imagenes","imagenes_conservar"}}
        if any(not isinstance(value,str) for value in data.values()):
            raise HTTPException(422,"Campos de publicación inválidos.")
        retained=None
        if "imagenes_conservar" in form:
            try: retained=json.loads(form["imagenes_conservar"])
            except (ValueError,TypeError): raise HTTPException(422,"imagenes_conservar debe ser una lista JSON de IDs.") from None
            if not isinstance(retained,list):
                raise HTTPException(422,"imagenes_conservar debe ser una lista JSON de IDs.")
        files=[]
        for image in form.getlist("imagenes")+form.getlist("imagen"):
            if not hasattr(image,"read") or not image.filename:
                raise HTTPException(422,"Imagen inválida.")
            if image.content_type not in {"image/jpeg","image/png","image/webp"}:
                raise HTTPException(415,"Usa imágenes JPEG, PNG o WebP.")
            files.append((await image.read(MAX_IMAGE_BYTES+1),image.content_type))
        return data,files,retained
    finally:
        await form.close()


@router.post("/api/publicaciones",status_code=201,response_model=PublicationSaved,openapi_extra=MULTIPART)
async def create(request:Request,identity=Depends(confirmed_actor),app=Depends(service)):
    data,images,retained=await publication_form(request)
    id=await run_in_threadpool(app.save,identity.user_id,data,images,retained=retained,key=request.headers.get("Idempotency-Key"))
    row = await run_in_threadpool(app.get, id, identity.user_id)
    return {**await run_in_threadpool(saved_dto, app, row), "mensaje":"Publicación creada"}


@router.put(
    "/api/publicaciones/{id}", response_model=PublicationSaved, openapi_extra=EDIT_MULTIPART,
    responses={409: {"description": "Conflicto de origen, estado o idempotencia."}},
)
async def edit(id:int,request:Request,identity=Depends(confirmed_actor),app=Depends(service)):
    previous = await run_in_threadpool(app.get, id, identity.user_id)
    data,images,retained=await publication_form(request)
    data.setdefault("permitir_comentarios",previous["permitir_comentarios"])
    await run_in_threadpool(app.save,identity.user_id,data,images,id,retained,key=request.headers.get("Idempotency-Key"))
    row = await run_in_threadpool(app.get, id, identity.user_id)
    return {**await run_in_threadpool(saved_dto, app, row), "mensaje":"Publicación actualizada"}


@router.patch("/api/publicaciones/{id}/cerrar",response_model=Publication)
def close(id:int,identity=Depends(confirmed_actor),app=Depends(service)):
    return saved_dto(app, app.close(identity.user_id, id))


# Pending contract and database permissions. Keep physical deletion off the API.
def delete(id:int,identity=Depends(confirmed_actor),app=Depends(service)):
    app.delete(identity.user_id,id)


@router.post("/api/publicaciones/{id}/postulaciones",status_code=201)
def postulate(id:int,data:PostulationCreate|None=None,identity=Depends(confirmed_actor),app=Depends(service)):
    return app.postulate(identity.user_id,id,data.motivo_postulante if data is not None else "")


@router.get("/api/postulaciones/mias")
def my_applications(limite:int|None=Query(None,ge=1,le=100),cursor:str|None=Query(None,min_length=1,max_length=1024),estado:Literal["Pendiente","Preseleccionada","Aceptada","Rechazada","Cancelada"]|None=None,identity=Depends(confirmed_actor),app=Depends(service)):
    if limite is not None or cursor is not None or estado is not None:
        return app.application_page(identity.user_id,limit=limite or 20,cursor=cursor,state=estado)
    return app.repository.applications(owner=identity.user_id)


@router.get("/api/publicaciones/{id}/postulantes")
def applicants(id:int,limite:int|None=Query(None,ge=1,le=100),cursor:str|None=Query(None,min_length=1,max_length=1024),estado:Literal["Pendiente","Preseleccionada","Aceptada","Rechazada","Cancelada"]|None=None,identity=Depends(confirmed_actor),app=Depends(service)):
    if limite is not None or cursor is not None or estado is not None:
        return app.application_page(identity.user_id,publication=id,limit=limite or 20,cursor=cursor,state=estado)
    return app.applicants(identity.user_id,id)


@router.post("/api/postulaciones/{id}/retiro")
def withdraw(id:int,identity=Depends(confirmed_actor),app=Depends(service)):
    return app.withdraw(identity.user_id,id)


class Decision(BaseModel):
    model_config=ConfigDict(extra="forbid")
    estado:Literal["Preseleccionada","Aceptada","Rechazada"]
    motivo:str|None=Field(default=None,max_length=1000)


@router.patch("/api/postulaciones/{id}/estado")
def decide(id:int,data:Decision,idempotency_key:str|None=Header(None),identity=Depends(confirmed_actor),app=Depends(service)):
    status,result=app.decide(identity.user_id,id,data.estado,data.motivo,idempotency_key)
    return JSONResponse(jsonable_encoder(result),status_code=status)


@router.get("/api/postulaciones/{id}")
def application_detail(id:int,identity=Depends(confirmed_actor),app=Depends(service)):
    return Admissions(app).detail(identity.user_id,id)


@router.get("/internal/v1/resumen")
def summary(_=Depends(admin_actor),app=Depends(service)):
    return {"publicaciones":app.repository.count()}


@router.get("/api/admin/publicaciones")
def admin_publications(limite:int=Query(20,ge=1,le=100),pagina:int=Query(1,ge=1,le=100000),_=Depends(admin_actor),app=Depends(service)):
    rows=app.repository.admin_list(limite,pagina)
    return {"items":[{**{k:v for k,v in dto(row,app.occupancy).items() if k in {"id","titulo","precio","ubicacion","estado","cupos_totales"}}, "oculta_por_moderacion": bool(row.get("oculta_por_moderacion"))} for row in rows[:limite]],"pagina":pagina,"hay_mas":len(rows)>limite}


@router.get("/internal/publicaciones/{id}/propietario",dependencies=[Depends(internal_service)])
def departure_owner(id:int,app=Depends(service)):
    row=app.repository.publication(id)
    if row is None:
        raise HTTPException(404,"Publicación no encontrada.")
    return {"id_propietario":row["id_usuario"]}
