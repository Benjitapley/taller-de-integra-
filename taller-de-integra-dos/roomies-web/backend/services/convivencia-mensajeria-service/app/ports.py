"""Puertos HTTP para identidad, reservas y proyecciones."""
from typing import Protocol
from uuid import UUID

import httpx
from pydantic import ValidationError

from backend.service_runtime.settings import service_url
from backend.service_runtime.reporting_security import service_token
from backend.service_runtime.contracts import DependencyUnavailable
from backend.service_runtime.delivery import DeliveryFailure, response_failure
from app.models import Reservation, OccupancyConfirmation, ServiceError, unavailable


class IdentityPort(Protocol):
    def enabled(self, user_id: int) -> bool: ...


class PublicationPort(Protocol):
    def reserve(self, key: UUID, payload: dict) -> dict: ...
    def confirm(self, key: UUID, reservation: dict) -> None: ...
    def release(self, key: UUID, reservation: dict) -> None: ...


def headers(destination, variable, key=None):
    token = service_token("convivencia-mensajeria", destination, variable)
    result = {"Authorization": f"Bearer {token}"}
    if key is not None:
        result["Idempotency-Key"] = str(key)
    return result


class HttpIdentity:
    def names(self, user_ids):
        if not user_ids:
            return {}
        try:
            url = service_url("AUTH_USERS_UPSTREAM_URL", docker_hosts=("auth-users",))
            with httpx.Client(timeout=3, trust_env=False, follow_redirects=False) as client:
                response = client.get(url + "/local/v1/usuarios/publicos", params={"ids": ",".join(map(str, user_ids))})
                response.raise_for_status()
                rows = response.json()
            return {row["id_usuario_PK"]: row["nombre"] for row in rows
                    if row.get("id_usuario_PK") in user_ids and isinstance(row.get("nombre"), str)}
        except Exception:
            raise unavailable() from None

    def enabled(self, user_id):
        try:
            url = service_url("AUTH_USERS_UPSTREAM_URL", docker_hosts=("auth-users",))
            with httpx.Client(timeout=3, trust_env=False, follow_redirects=False) as client:
                response = client.get(f"{url}/internal/v1/usuarios/{user_id}/habilitacion", headers=headers("auth-users", "CONVIVENCIA_AUTH_JWT_KEY"))
            if not response.is_success:
                raise response_failure(response.status_code)
            value = response.json()
            if set(value) != {"id_usuario", "habilitado"} or type(value["id_usuario"]) is not int or value["id_usuario"] != user_id or type(value["habilitado"]) is not bool:
                raise ValueError()
            return value["habilitado"]
        except DeliveryFailure as error:
            raise unavailable(error) from None
        except httpx.TimeoutException:
            raise unavailable(DeliveryFailure("timeout")) from None
        except httpx.RequestError:
            raise unavailable(DeliveryFailure("transport")) from None
        except DependencyUnavailable:
            raise unavailable(DeliveryFailure("configuration")) from None
        except (ValueError, TypeError, KeyError, AttributeError):
            raise unavailable(DeliveryFailure("response")) from None


class HttpPublications:
    def expulsion_occupancy(self, publication_id, projection, key):
        self.request("PUT", f"/internal/convivencia/publicaciones/{publication_id}/ocupacion", key, projection)

    def request(self, method, path, key, payload=None):
        try:
            url = service_url("LISTADO_UPSTREAM_URL", docker_hosts=("listado", "listado-applications"))
            with httpx.Client(timeout=3, trust_env=False, follow_redirects=False) as client:
                response = client.request(method, url + path, headers=headers("listado-applications", "CONVIVENCIA_LISTADO_JWT_KEY", key), json=payload)
            if response.status_code == 409:
                try:
                    value = response.json()
                except ValueError:
                    value = None
                messages = {
                    "NO_CAPACITY": "No quedan cupos disponibles.",
                    "CAPACITY_VERSION_CONFLICT": "La versión de capacidad no coincide.",
                    "APPLICATION_NOT_ACCEPTED": "La postulación no tiene una intención de admisión vigente.",
                    "PUBLICATION_CLOSED": "La publicación está cerrada.",
                    "IDEMPOTENCY_CONFLICT": "La clave corresponde a otra operación.",
                    "APPLICATION_ALREADY_PROCESSED": "La postulación ya fue incorporada.",
                }
                if isinstance(value, dict) and value.get("code") in messages:
                    error = ServiceError(value["code"], messages[value["code"]])
                    error.retry_delay = response_failure(409).delay
                    raise error
            if not response.is_success:
                raise response_failure(response.status_code)
            return response
        except ServiceError:
            raise
        except DeliveryFailure as error:
            raise unavailable(error) from None
        except httpx.TimeoutException:
            raise unavailable(DeliveryFailure("timeout")) from None
        except httpx.RequestError:
            raise unavailable(DeliveryFailure("transport")) from None
        except DependencyUnavailable:
            raise unavailable(DeliveryFailure("configuration")) from None
        except (ValueError, TypeError, KeyError, AttributeError):
            raise unavailable(DeliveryFailure("response")) from None

    def reserve(self, key, payload):
        response = self.request("POST", f"/internal/publicaciones/{payload['id_publicacion']}/reservas", key, {**payload, "id_operacion": str(key)})
        try:
            reservation = Reservation.model_validate(response.json())
            if reservation.model_dump(exclude={"id_reserva", "cupos_totales"}) != payload:
                raise ValueError()
            return reservation.model_dump(mode="json")
        except (ValidationError, ValueError):
            raise unavailable() from None

    def confirm(self, key, reservation):
        try:
            confirmation = OccupancyConfirmation.model_validate(reservation["confirmacion"]).model_dump()
        except (KeyError, ValidationError, TypeError):
            raise unavailable() from None
        path = f"/internal/publicaciones/{reservation['id_publicacion']}/reservas/{reservation['id_reserva']}/confirmacion"
        self.request("PUT", path, key, confirmation)

    def release(self, key, reservation):
        path = f"/internal/publicaciones/{reservation['id_publicacion']}/reservas/{reservation['id_reserva']}"
        self.request("DELETE", path, key)


    def owner(self, publication_id):
        response = self.request("GET", f"/internal/publicaciones/{publication_id}/propietario", None)
        try:
            value = response.json()
        except ValueError:
            raise unavailable() from None
        owner = value.get("id_propietario") if isinstance(value, dict) else None
        if type(owner) is not int or not 1 <= owner <= 2**63 - 1:
            raise unavailable()
        return owner

    def occupancy(self, payload, key):
        self.request("PUT", f"/internal/publicaciones/{payload['id_publicacion']}/ocupacion", key,
                     {k: payload[k] for k in ("ocupacion", "version_ocupacion", "finalizado")})

    def owned_by(self, publication_id, user_id, token):
        # user_id viene de confirmed_actor, nunca del payload del cliente.
        # El DTO público puede omitir id_propietario; la API interna es la
        # autoridad compartida con expel y autentica al servicio llamante.
        return self.owner(publication_id) == user_id
