from uuid import uuid4
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.api import routes
from app.api.routes import ModerationInput
from app.application.service import Publications
from app.domain.publications import validate_publication
from backend.service_runtime.contracts import Actor, RuleViolation
from backend.service_runtime.http import configure
from backend.service_runtime.security import admin_actor

DATA = {"titulo":"Aviso moderado", "descripcion":"Prueba de moderación", "ubicacion":"Temuco", "precio":"100000", "cupos_totales":"2", "tipo":"Arrendador", "categoria":"ofrezco", "tipo_vivienda":"casa", "mascota":"no", "id_region":"9", "id_comuna":"9101"}


def test_moderation_is_reversible_idempotent_and_preserves_rental(repository, admin_connection):
    identifier = repository.create(15, validate_publication(DATA))
    application = repository.postulate(identifier, 17)
    before = repository.publication(identifier)
    reason = ModerationInput(oculta=True, oculta_esperada=False, motivo="Contenido engañoso verificado", id_reporte=2)
    operation = uuid4()
    first = repository.moderate(identifier, 18, reason, operation)
    assert repository.moderate(identifier, 18, reason, operation) == first
    assert not repository.list_publications({})
    assert repository.list_publications({},owner=15)[0]['oculta_por_moderacion'] is True
    current = repository.publication(identifier)
    for field in ('estado','cupos_totales','ocupacion_confirmada'):
        assert current[field] == before[field]
    assert admin_connection.execute("SELECT estado FROM listado_applications.postulacion WHERE id_postulacion=%s",(application['id_postulacion'],)).fetchone()['estado']=='Pendiente'
    with pytest.raises(RuleViolation) as conflict:
        repository.moderate(identifier,18,reason,uuid4())
    assert conflict.value.status==409
    with pytest.raises(RuleViolation):
        repository.moderate(identifier,18,reason.model_copy(update={'motivo':'Otro motivo'}),operation)
    service = Publications(repository,Mock(),Mock())
    with pytest.raises(RuleViolation) as denied: service.postulate(19,identifier,'Quiero postular')
    assert denied.value.status==409
    restored = repository.moderate(identifier,18,ModerationInput(oculta=False,oculta_esperada=True,motivo='Datos corregidos',id_reporte=2),uuid4())
    assert restored['oculta'] is False and len(repository.list_publications({}))==1
    history=repository.moderation_contexts([identifier])[0]['historial']
    assert len(history)==2 and history[0]['oculta_nueva'] is False


def test_hidden_detail_and_admin_permissions(repository,monkeypatch):
    identifier=repository.create(15,validate_publication(DATA))
    repository.moderate(identifier,18,ModerationInput(oculta=True,oculta_esperada=False,motivo='Revisión'),uuid4())
    app=FastAPI();configure(app);app.include_router(routes.router)
    app.dependency_overrides[routes.service]=lambda:Publications(repository,Mock(),Mock())
    with TestClient(app) as web:
        assert web.get(f'/api/publicaciones/{identifier}/detalle').status_code==404
        assert web.get(f'/api/publicaciones/{identifier}/cupos').status_code==404
        path=f'/api/admin/publicaciones/{identifier}/moderacion'
        assert web.get(path).status_code==401
        app.dependency_overrides[admin_actor]=lambda:Actor(uuid4(),18,True,True)
        assert web.get(path).json()['oculta'] is True
        for body in ({'oculta':False,'oculta_esperada':True,'motivo':' '}, {'oculta':False,'oculta_esperada':True,'motivo':'Ok','id_administrador':5}):
            assert web.patch(path,json=body,headers={'Idempotency-Key':str(uuid4())}).status_code==422


def test_two_admins_cannot_apply_the_same_stale_decision(repository):
    from concurrent.futures import ThreadPoolExecutor
    from app.infrastructure.repository import PostgresPublications
    identifier=repository.create(15,validate_publication(DATA))
    data=ModerationInput(oculta=True,oculta_esperada=False,motivo='Moderación concurrente')
    def apply(_):
        try:
            PostgresPublications().moderate(identifier,18,data,uuid4())
            return 200
        except RuleViolation as error:
            return error.status
    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(apply,range(2)))==[200,409]
    assert len(repository.moderation_contexts([identifier])[0]['historial'])==1


def test_owner_and_admin_receive_visibility_without_report_details(repository):
    from backend.service_runtime.security import confirmed_actor
    identifier=repository.create(15,validate_publication(DATA))
    repository.moderate(identifier,18,ModerationInput(oculta=True,oculta_esperada=False,motivo='Nota solo administrativa',id_reporte=2),uuid4())
    app=FastAPI();configure(app);app.include_router(routes.router)
    app.dependency_overrides[routes.service]=lambda:Publications(repository,Mock(),Mock())
    app.dependency_overrides[confirmed_actor]=lambda:Actor(uuid4(),15,True)
    app.dependency_overrides[admin_actor]=lambda:Actor(uuid4(),18,True,True)
    with TestClient(app) as web:
        own=web.get('/api/publicaciones/mias')
        assert own.status_code==200
        assert own.json()['items'][0]['oculta_por_moderacion'] is True
        assert 'Nota solo administrativa' not in own.text and 'id_reporte' not in own.text
        admin=web.get('/api/admin/publicaciones')
        assert admin.status_code==200 and admin.json()['items'][0]['oculta_por_moderacion'] is True
        assert 'Nota solo administrativa' not in admin.text
        assert web.get('/api/publicaciones').json()['items']==[]
