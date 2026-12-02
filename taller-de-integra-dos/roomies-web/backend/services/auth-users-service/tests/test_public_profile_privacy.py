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
    assert checks == [{"consulta": "Temuco", "comuna": "Temuco"}]
