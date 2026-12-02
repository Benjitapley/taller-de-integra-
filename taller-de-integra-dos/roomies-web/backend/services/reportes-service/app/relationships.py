"""Consultas directas a los dueños de los datos utilizados para autorizar."""
import httpx

from backend.service_runtime.contracts import DependencyUnavailable
from backend.service_runtime.reporting_security import report_service_token
from backend.service_runtime.settings import service_url


class Relationships:
    def __init__(self, transport=None):
        self.transport = transport

    def _read(self, service, variable, key_variable, path, *, params=None, allow_missing=False):
        token = report_service_token(service, key_variable)
        url = service_url(variable, docker_hosts=(service,))
        try:
            with httpx.Client(timeout=3, trust_env=False, follow_redirects=False, transport=self.transport) as client:
                response = client.get(url + path, params=params, headers={"Authorization": f"Bearer {token}"})
            if response.status_code == 404 and allow_missing and response.json() == {"codigo": "PUBLICACION_NO_ENCONTRADA"}:
                return None
            response.raise_for_status()
            payload = response.json()
            if not isinstance(payload, dict):
                raise ValueError()
            return payload
        except (httpx.HTTPError, ValueError):
            raise DependencyUnavailable() from None

    def publication_owner(self, publication_id):
        payload = self._read(
            "listado-applications", "LISTADO_UPSTREAM_URL", "REPORTES_LISTADO_JWT_KEY",
            f"/internal/publicaciones/{publication_id}",
            allow_missing=True,
        )
        if payload is None:
            return None
        owner = payload.get("id_propietario")
        reported = payload.get("id_publicacion")
        if type(owner) is not int or owner < 1 or type(reported) is not int or reported != publication_id:
            raise DependencyUnavailable()
        return owner

    def related_users(self, actor_id, target_id):
        pair = {"a": actor_id, "b": target_id}
        match = self._read(
            "match-conexion", "MATCH_UPSTREAM_URL", "REPORTES_MATCH_JWT_KEY", "/internal/conexiones/relacion", params=pair,
        )
        accepted = match.get("existio")
        if type(accepted) is not bool:
            raise DependencyUnavailable()
        if accepted:
            return True
        rental = self._read(
            "convivencia-mensajeria", "CONVIVENCIA_UPSTREAM_URL", "REPORTES_CONVIVENCIA_JWT_KEY",
            "/internal/convivencia/relacion", params=pair,
        )
        overlap = rental.get("coincidio")
        if type(overlap) is not bool:
            raise DependencyUnavailable()
        return overlap

    def profiles(self, **params):
        url = service_url("AUTH_USERS_UPSTREAM_URL", docker_hosts=("auth-users",))
        try:
            with httpx.Client(timeout=3, trust_env=False, follow_redirects=False, transport=self.transport) as client:
                response = client.get(url + "/local/v1/usuarios/publicos", params=params)
            response.raise_for_status()
            rows = response.json()
            if not isinstance(rows, list) or any(not isinstance(row, dict) or type(row.get("id_usuario_PK")) is not int for row in rows):
                raise ValueError()
            return rows
        except (httpx.HTTPError, ValueError):
            raise DependencyUnavailable() from None

    def publications(self, **params):
        data = self._read("listado-applications", "LISTADO_UPSTREAM_URL", "REPORTES_LISTADO_JWT_KEY",
                          "/internal/reportes/publicaciones", params=params)
        rows = data.get("items")
        if not isinstance(rows, list) or len(rows) > 100 or any(not isinstance(row, dict) or type(row.get("id_publicacion")) is not int for row in rows):
            raise DependencyUnavailable()
        return rows

    def search_targets(self, query):
        return {"users": [row["id_usuario_PK"] for row in self.profiles(consulta=query)],
                "publications": [row["id_publicacion"] for row in self.publications(consulta=query)]}

    def describe(self, rows):
        publication_ids = sorted({row['id_publicacion_reportada'] for row in rows if row.get('id_publicacion_reportada')})
        publications = {row['id_publicacion']: row for row in self.publications(ids=','.join(map(str,publication_ids)))} if publication_ids else {}
        user_ids = {row['id_denunciante'] for row in rows} | {row['id_usuario_reportado'] for row in rows if row.get('id_usuario_reportado')}
        for row in rows:
            user_ids.update(entry['id_administrador'] for entry in row.get('historial', []))
        for publication in publications.values():
            user_ids.add(publication['id_propietario'])
            user_ids.update(entry['id_administrador'] for entry in publication['historial'])
        people = {}
        ids = sorted(user_ids)
        for start in range(0,len(ids),100):
            people.update({row['id_usuario_PK']: row for row in self.profiles(ids=','.join(map(str,ids[start:start+100])))})
        return people, publications
