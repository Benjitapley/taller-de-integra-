from datetime import datetime
import hashlib
import json

import jwt

from backend.service_runtime.contracts import RuleViolation, DependencyUnavailable
from backend.service_runtime.reporting_security import service_key
from app.models import MAX_ID

TRANSITIONS = {
    "Pendiente": {"En_Revision", "Descartado"},
    "En_Revision": {"Resuelto", "Descartado"},
}


def check_transition(before, after):
    if after not in TRANSITIONS.get(before, ()):
        raise RuleViolation("Transición de estado no permitida. Actualiza el reporte.", 409)


class Reports:
    def __init__(self, repository, relationships):
        self.repository = repository
        self.relationships = relationships

    def create(self, actor_id, data, operation=None):
        if data.id_usuario_reportado is not None:
            raise RuleViolation("Solo se pueden reportar publicaciones.", 422)
        fingerprint = hashlib.sha256(json.dumps(data.model_dump(), sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        if operation is not None:
            previous = self.repository.operation(actor_id, operation, fingerprint)
            if previous is not None:
                return previous
        if data.id_usuario_reportado is not None:
            if actor_id == data.id_usuario_reportado or not self.relationships.related_users(actor_id, data.id_usuario_reportado):
                raise RuleViolation("Para reportar a una persona debes haber tenido una conexión aceptada o haber convivido con ella.", 403)
        else:
            owner = self.relationships.publication_owner(data.id_publicacion_reportada)
            if owner is None:
                raise RuleViolation("Publicación no encontrada.", 404)
            if owner == actor_id:
                raise RuleViolation("No puedes reportar tu propia publicación.", 403)
        return self.repository.create(actor_id, data, operation, fingerprint) if operation else self.repository.create(actor_id, data)

    def mine(self, actor_id, limit, cursor):
        return self._page(actor_id, limit, cursor, "mis-reportes",
                          lambda size, before: self.repository.mine(actor_id, size, before))

    def enrich(self, rows, detail=False):
        if not rows or not callable(getattr(self.relationships, 'describe', None)):
            return rows
        try:
            people, publications = self.relationships.describe(rows)
        except DependencyUnavailable:
            if detail:
                for row in rows: row['contexto'] = {"disponible": False}
            return rows
        def name(identifier):
            return people.get(identifier, {}).get('nombre')
        for row in rows:
            row['nombre_denunciante'] = name(row['id_denunciante'])
            publication = publications.get(row['id_publicacion_reportada'])
            row['nombre_objetivo'] = publication['titulo'] if publication else name(row['id_usuario_reportado'])
            for entry in row.get('historial', []): entry['nombre_administrador'] = name(entry['id_administrador'])
            if detail:
                if publication:
                    publication['nombre_propietario'] = name(publication['id_propietario'])
                    for entry in publication['historial']: entry['nombre_administrador'] = name(entry['id_administrador'])
                    row['contexto'] = {"disponible": True, "publicacion": publication}
                else:
                    person = people.get(row['id_usuario_reportado'])
                    row['contexto'] = {"disponible": bool(person), "persona": person} if person else {"disponible": False}
        return rows

    def summary(self):
        return {"estados": self.repository.summary(),
                "pendientes_antiguos": self.enrich(self.repository.moderation_queue('Pendiente', None, 5, None, order='antiguos'))}

    def admin_queue(self, admin_id, limit, cursor, status, kind, category=None, query=None, order="recientes"):
        filters = {"estado": status, "tipo": kind}
        targets = self.relationships.search_targets(query) if query else None
        if category is not None: filters['categoria'] = category
        if query is not None: filters['consulta'] = query
        if order != 'recientes': filters['orden'] = order
        def load(size, before):
            if category is None and query is None and order == 'recientes':
                return self.repository.moderation_queue(status, kind, size, before)
            return self.repository.moderation_queue(status, kind, size, before, category, query, targets, order)
        # Bind all search filters without embedding long or private search text in the cursor.
        if category is not None or query is not None or order != 'recientes':
            filters = {"huella": hashlib.sha256(json.dumps(filters, sort_keys=True).encode()).hexdigest()}
        page = self._page(admin_id, limit, cursor, "admin-reportes", load, filters)
        page['items'] = self.enrich(page['items'])
        return page

    def detail(self, report_id):
        row = self.repository.detail(report_id)
        if row is None:
            raise RuleViolation("Reporte no encontrado.", 404)
        return self.enrich([row], detail=True)[0]

    def review(self, report_id, administrator_id, data):
        row = self.repository.review(report_id, administrator_id, data, check_transition)
        if row is None:
            raise RuleViolation("Reporte no encontrado.", 404)
        return self.enrich([row], detail=True)[0]

    @staticmethod
    def _page(actor_id, limit, cursor, audience, load, filters=None):
        key = service_key("REPORTES_CURSOR_SECRET")
        before = None
        if cursor is not None:
            try:
                data = jwt.decode(cursor, key, algorithms=["HS256"], audience=audience)
                if data["sub"] != str(actor_id) or data.get("filtros") != filters or type(data["id"]) is not int or not 0 < data["id"] <= MAX_ID:
                    raise ValueError()
                date = datetime.fromisoformat(data["fecha"])
                if date.tzinfo is None:
                    raise ValueError()
                before = (date, data["id"])
            except (jwt.PyJWTError, TypeError, ValueError, KeyError):
                raise RuleViolation("Cursor inválido.", 422) from None
        rows = load(limit + 1, before)
        items = rows[:limit]
        next_cursor = None
        if len(rows) > limit:
            last = items[-1]
            claims = {"sub": str(actor_id), "aud": audience, "fecha": last["fecha"].isoformat(), "id": last["id_reporte"]}
            if filters is not None:
                claims["filtros"] = filters
            next_cursor = jwt.encode(claims, key, algorithm="HS256")
        return {"items": items, "siguiente_cursor": next_cursor}
