"""Reglas de publicaciones y postulaciones sin persistencia ni proveedores."""
from decimal import Decimal, InvalidOperation
import json
from typing import Protocol
from backend.service_runtime.contracts import RuleViolation, DependencyUnavailable


class OccupancyPort(Protocol):
    def active_members(self, publication_id: int) -> int: ...


def available(publication, occupancy: OccupancyPort):
    if publication["estado"] == "Cerrada":
        return 0
    if "ocupacion_confirmada" in publication:
        count = publication["ocupacion_confirmada"]
        if type(count) is not int or not 0 <= count <= publication["cupos_totales"]:
            raise DependencyUnavailable("La ocupación de la publicación aún no está confirmada.")
        return max(0,publication["cupos_totales"] - count - publication.get("cupos_reservados",0))
    if publication["estado"] == "Disponible":
        return publication["cupos_totales"]
    count=occupancy.active_members(publication["id_publicacion"])
    if type(count) is not int or not 0 <= count <= publication["cupos_totales"]:
        raise RuleViolation("Ocupación inconsistente.",503)
    return publication["cupos_totales"]-count


def validate_origin_edit(previous, changes):
    if any(field in changes and changes[field] != previous[field] for field in ("tipo", "categoria")):
        raise RuleViolation("El origen original de la publicación no puede modificarse.", 409)


def validate_publication(data):
    limits={"titulo":200,"ubicacion":250,"descripcion":5000}
    normalized=dict(data)
    data = {"categoria": "busco" if data.get("tipo") == "Compartida" else "ofrezco", "mascota": "no", **data}
    if "reglas_arrendador" in data and "reglas" in data:
        raise RuleViolation("Envía un solo campo de reglas.")
    if isinstance(data.get("tipo_vivienda"), str):
        data["tipo_vivienda"] = data["tipo_vivienda"].lower()
    for key,limit in limits.items():
        value=data.get(key)
        if not isinstance(value,str) or not value.strip() or len(value)>limit or "\x00" in value:
            raise RuleViolation("Completa título, ubicación y descripción dentro de sus límites.")
        normalized[key]=value.strip()
    choices={"tipo":{"Arrendador","Compartida"},"categoria":{"ofrezco","busco"},"tipo_vivienda":{"casa","departamento","habitacion"},"mascota":{"si","no"}}
    if any(data.get(key) not in values for key,values in choices.items()):
        raise RuleViolation("Tipo o características de publicación inválidos.")
    if (data["tipo"], data["categoria"]) not in {("Arrendador", "ofrezco"), ("Compartida", "busco")}:
        raise RuleViolation("El tipo y la intención de la publicación no coinciden.")
    try:
        price=Decimal(str(data["precio"]))
        if not price.is_finite() or price<0 or price>Decimal("10000000") or price != price.to_integral_value():
            raise ValueError()
        total=int(str(data["cupos_totales"]))
        if str(total)!=str(data["cupos_totales"]) or not 1<=total<=10:
            raise ValueError()
    except (ValueError,TypeError,KeyError,InvalidOperation):
        raise RuleViolation("El precio debe ser un entero entre 0 y 10000000 CLP y la capacidad debe estar entre 1 y 10 personas.") from None
    normalized.update(precio=int(price),cupos_totales=total)
    try:
        for key in ("id_region", "id_comuna"):
            value = int(str(data[key]))
            if str(value) != str(data[key]) or value < 1:
                raise ValueError()
            normalized[key] = value
        canonical_rules = "reglas_arrendador" in data
        count_limit, length_limit = (20, 300) if canonical_rules else (50, 1000)
        rules = data.get("reglas_arrendador", data.get("reglas", []))
        if isinstance(rules, str):
            rules = json.loads(rules)
        if (not isinstance(rules, list) or len(rules) > count_limit
                or any(not isinstance(rule, str) or not rule.strip() or len(rule) > length_limit or "\x00" in rule for rule in rules)):
            raise ValueError()
        normalized["reglas"] = [rule.strip() for rule in rules]
    except (ValueError, TypeError, KeyError):
        raise RuleViolation("Región, comuna o reglas inválidas.") from None
    flag=data.get("permitir_comentarios",False)
    if flag not in (True,False,"true","false"):
        raise RuleViolation("Configuración de comentarios inválida.")
    normalized["permitir_comentarios"]=flag in (True,"true")
    normalized.update({key: data[key] for key in choices})
    return {k:normalized[k] for k in (*limits,*choices,"precio","cupos_totales","permitir_comentarios","id_region","id_comuna","reglas")}


TRANSITIONS={"Pendiente":{"Preseleccionada","Rechazada","Cancelada"},"Preseleccionada":{"Aceptada","Rechazada","Cancelada"},"Aceptada":set(),"Rechazada":set(),"Cancelada":set()}


def transition(application, publication, actor_id, target, reason):
    if target not in TRANSITIONS:
        raise RuleViolation("Estado de postulación inválido.")
    if target=="Cancelada":
        if application["id_usuario"]!=actor_id:
            raise RuleViolation("Solo el postulante puede cancelar.",403)
    elif publication["id_usuario"]!=actor_id:
        raise RuleViolation("Solo el arrendador puede decidir.",403)
    if application["estado"]==target:
        return False
    if target not in TRANSITIONS.get(application["estado"],set()):
        raise RuleViolation("Transición de postulación inválida.",409)
    if publication["estado"]=="Cerrada" and target not in {"Rechazada","Cancelada"}:
        raise RuleViolation("La publicación está cerrada.",409)
    if reason is not None and (not isinstance(reason,str) or len(reason)>1000 or "\x00" in reason):
        raise RuleViolation("Motivo inválido.")
    if target in {"Rechazada","Cancelada"} and not (reason or "").strip():
        raise RuleViolation("Indica un motivo.")
    return True
