"""Puertos de ocupación y notificación; nunca consultan tablas de otros dominios."""
from uuid import UUID
import httpx
from backend.service_runtime.contracts import DependencyUnavailable, RuleViolation
from backend.service_runtime.delivery import DeliveryFailure, response_failure
from backend.service_runtime.notifications import send_notification
from backend.service_runtime.settings import service_url
from backend.service_runtime.reporting_security import service_token


INCORPORATION_ERRORS = {
    "USER_ALREADY_ACTIVE": (409, "El usuario ya tiene una pertenencia activa."),
    "IDEMPOTENCY_CONFLICT": (409, "La clave de reintento corresponde a otra solicitud."),
    "CAPACITY_VERSION_CONFLICT": (409, "La version de capacidad cambio; consulta Listado."),
    "NO_CAPACITY": (409, "No queda capacidad para incorporar al usuario."),
    "APPLICATION_ALREADY_PROCESSED": (409, "La postulacion ya tiene otra incorporacion."),
    "APPLICATION_NOT_ACCEPTED": (409, "La postulacion todavia no esta aceptada."),
    "PUBLICATION_CLOSED": (409, "La publicacion esta cerrada."),
    "USER_NOT_ENABLED": (403, "El usuario no esta habilitado para incorporarse."),
    "INVALID_REQUEST": (422, "Solicitud de incorporacion invalida."),
}


class IncorporationRejected(RuleViolation):
    def __init__(self, code):
        status, message = INCORPORATION_ERRORS[code]
        super().__init__(message, status)
        self.code = code


class HttpIncorporations:
    """Contrato de incorporación: solo el recibo validado permite confirmar Aceptada."""

    def incorporate(self, payload, idempotency_key):
        fields = {"id_postulacion", "id_publicacion", "id_usuario", "version_capacidad"}
        try:
            if (not isinstance(payload, dict) or set(payload) != fields
                    or any(type(value) is not int or not 1 <= value <= 9223372036854775807 for value in payload.values())
                    or not isinstance(idempotency_key, str) or str(UUID(idempotency_key)) != idempotency_key):
                raise ValueError()
        except (ValueError, TypeError, AttributeError):
            raise IncorporationRejected("INVALID_REQUEST") from None
        try:
            token = service_token("listado-applications", "convivencia-mensajeria", "LISTADO_CONVIVENCIA_JWT_KEY")
            url = service_url("CONVIVENCIA_UPSTREAM_URL", docker_hosts=("convivencia-mensajeria",))
        except DependencyUnavailable:
            raise DeliveryFailure("configuration") from None
        try:
            with httpx.Client(timeout=5, trust_env=False, follow_redirects=False) as client:
                response = client.post(url + "/internal/incorporaciones", json=payload,
                                       headers={"Authorization": f"Bearer {token}", "Idempotency-Key": idempotency_key})
            if response.status_code != 201:
                try:
                    value = response.json()
                except ValueError:
                    value = None
                code = value.get("code") if isinstance(value, dict) else None
                if isinstance(code, str) and code in INCORPORATION_ERRORS and response.status_code == INCORPORATION_ERRORS[code][0]:
                    raise IncorporationRejected(code)
                raise response_failure(response.status_code)
            value = response.json()
            if (not isinstance(value, dict)
                    or set(value) != {"id_incorporacion", "id_arriendo", "id_publicacion", "id_usuario", "estado", "confirmacion_publicacion"}
                    or value["id_incorporacion"] != idempotency_key
                    or type(value["id_arriendo"]) is not int or not 1 <= value["id_arriendo"] <= 9223372036854775807
                    or any(type(value[name]) is not int or value[name] != payload[name] for name in ("id_publicacion", "id_usuario"))
                    or value["estado"] != "Activa" or value["confirmacion_publicacion"] != "Pendiente"
                    or response.headers.get("Idempotency-Replayed") not in {"true", "false"}):
                raise ValueError()
            return value
        except httpx.TimeoutException:
            raise DeliveryFailure("timeout") from None
        except httpx.RequestError:
            raise DeliveryFailure("transport") from None
        except ValueError:
            raise DeliveryFailure("response") from None


class UnavailableOccupancy:
    def active_members(self,publication_id):
        raise DependencyUnavailable("Convivencia pertenece a la siguiente etapa.")


class HttpOwners:
    def exists(self, user_id):
        return any(row.get("id_usuario_PK") == user_id for row in self._profiles({"ids": str(user_id)}))

    def summaries(self, user_ids):
        if not user_ids:
            return {}
        requested = set(user_ids)
        rows = self._profiles({"ids": ",".join(map(str, user_ids)), "incluir_foto": "true"})
        return {
            row["id_usuario_PK"]: {"id_usuario": row["id_usuario_PK"], "nombre": row["nombre"],
                                   "foto": row.get("foto_perfil") if isinstance(row.get("foto_perfil"), str) else None}
            for row in rows
            if type(row.get("id_usuario_PK")) is int and row["id_usuario_PK"] in requested
            and isinstance(row.get("nombre"), str)
        }

    def _profiles(self, params):
        url = service_url("AUTH_USERS_UPSTREAM_URL", docker_hosts=("auth-users",))
        try:
            with httpx.Client(timeout=3, trust_env=False, follow_redirects=False) as client:
                response = client.get(url + "/local/v1/usuarios/publicos", params=params)
                response.raise_for_status()
                rows = response.json()
                if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
                    raise ValueError()
                return rows
        except Exception:
            raise DependencyUnavailable() from None


class HttpNotifications:
    def send(self, event):
        send_notification({**event, "tipo": "postulacion_resultado"})
