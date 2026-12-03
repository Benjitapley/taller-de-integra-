from datetime import date
from types import SimpleNamespace
from uuid import UUID

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
import pytest

from app.api.routes import local_users
from app.domain.local_users import User
from backend.service_runtime.http import configure


@pytest.fixture
def profiles():
    subject = UUID("10000000-0000-4000-8000-000000000001")
    user = User(7, subject, "Persona sintética", date(1995, 1, 1), ciudad="Temuco",
                sobre_mi="Biografía sintética", foto_perfil="foto-sintetica")
    checks = []

    def search(filters):
        checks.append(filters)
        return [user]

    app = FastAPI()
    configure(app)
    app.include_router(local_users.router)
    app.dependency_overrides[local_users.users] = lambda: SimpleNamespace(
        repository=SimpleNamespace(public_search=search), own=lambda owner: user,
    )
    return app, TestClient(app), checks, subject


@pytest.mark.parametrize("prefix", ["local", "api"])
def test_public_alias_keeps_summary_and_photo_but_hides_personal_fields(profiles, prefix):
    _, client, checks, _ = profiles
    path = f"/{prefix}/v1/usuarios/publicos"
    result = client.get(path, params={"ids": "7", "incluir_foto": "true"},
                        headers={"Authorization": "Bearer synthetic"})
    assert result.status_code == 200
    item, = result.json()
    assert item["nombre"] == "Persona sintética"
    assert item["foto_perfil"] == "foto-sintetica"
    assert {"ciudad", "sobre_mi"}.isdisjoint(item)
    assert checks == [{"ids": [7]}]

    assert client.get(path, params={"id_comuna": 9101}).status_code == 422
    for filter_name in ("consulta", "comuna"):
        assert client.get(path, params={filter_name: "Temuco"}).status_code == 422
    assert checks == [{"ids": [7]}]


def test_private_search_checks_session_and_confirmed_email(profiles):
    app, client, checks, subject = profiles
    path = "/internal/v1/usuarios/perfiles"
    assert client.get(path).status_code == 401

    def revoked():
        raise HTTPException(401, "Sesión revocada.")

    app.dependency_overrides[local_users.identity] = revoked
    assert client.get(path).status_code == 401
    app.dependency_overrides[local_users.identity] = lambda: (subject, False)
    assert client.get(path).status_code == 403
    assert checks == []

    app.dependency_overrides[local_users.identity] = lambda: (subject, True)
    result = client.get(path, params={"consulta": "Temuco", "comuna": "Temuco"})
    assert result.status_code == 200
    assert result.headers["cache-control"] == "no-store"
    item, = result.json()
    assert item["ciudad"] == "Temuco"
    assert item["sobre_mi"] == "Biografía sintética"
    assert item["foto_perfil"] == "foto-sintetica"
    assert checks == [{"consulta": "Temuco", "comuna": "Temuco"}]


def test_report_service_reads_names_only_with_its_own_signed_token(profiles, monkeypatch):
    from backend.service_runtime.reporting_security import report_service_token, service_token
    monkeypatch.setenv('REPORTES_AUTH_JWT_KEY', 'synthetic-report-profile-names-key-000000000000')
    monkeypatch.setenv('OTHER_KEY', 'synthetic-other-service-names-key-000000000000')
    _, client, checks, _ = profiles
    path='/internal/reportes/perfiles'
    assert client.get(path,params={'ids':'7'}).status_code==401
    wrong=service_token('listado-applications','auth-users','OTHER_KEY')
    assert client.get(path,params={'ids':'7'},headers={'Authorization':f'Bearer {wrong}'}).status_code==403
    headers={'Authorization':'Bearer '+report_service_token('auth-users','REPORTES_AUTH_JWT_KEY')}
    for query,expected in [({'ids':'7'},{'ids':[7]}),({'consulta':'Persona'},{'consulta':'Persona'})]:
        response=client.get(path,params=query,headers=headers)
        assert response.status_code==200 and response.headers['cache-control']=='no-store'
        assert response.json()=={'items':[{'id_usuario_PK':7,'nombre':'Persona sintética'}]}
        assert checks[-1]==expected
    for query in [{},{'ids':'0'},{'ids':','.join(['7']*101)},{'ids':'7','consulta':'Persona'}]:
        assert client.get(path,params=query,headers=headers).status_code==422


def test_private_filters_preserve_interest_id_name_age_and_occupation(profiles):
    app, client, checks, subject = profiles
    app.dependency_overrides[local_users.identity] = lambda: (subject, True)
    response = client.get("/internal/v1/usuarios/perfiles", params={"consulta":"Camila","id_comuna":9101,"edad_min":20,"edad_max":30,"ocupacion":"Estudiante"})
    assert response.status_code == 200
    assert checks == [{"consulta":"Camila","id_comuna":9101,"edad_min":20,"edad_max":30,"ocupacion":"Estudiante"}]
    assert client.get("/internal/v1/usuarios/perfiles", params={"id_comuna":0}).status_code == 422


def test_private_search_rejects_another_region(profiles):
    app, client, checks, subject = profiles
    app.dependency_overrides[local_users.identity] = lambda: (subject, True)
    assert client.get("/internal/v1/usuarios/perfiles", params={"id_region":8}).status_code == 422
    assert checks == []
