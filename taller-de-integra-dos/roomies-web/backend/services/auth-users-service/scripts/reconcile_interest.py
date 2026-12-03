"""Audit by default; --apply fills only exact, unambiguous legacy commune matches.
Run inside Auth with its existing environment. No password or database URL is printed.
"""
import argparse
import json
import sys
import unicodedata
from pathlib import Path

_script = Path(__file__).resolve()
_root = next(parent for parent in _script.parents if (parent / "backend/service_runtime").is_dir())
sys.path[:0] = [str(_script.parents[1]), str(_root)]


def normalized(value):
    return " ".join("".join(char for char in unicodedata.normalize("NFKD", value or "") if not unicodedata.combining(char)).casefold().split())


def classify(row, communes):
    if row["id_comuna_interes"] is not None:
        return {"estado": "conservar", "motivo": "Ya tiene comuna seleccionada."}
    if row["id_region_interes"] not in (None, 9):
        return {"estado": "revisar", "motivo": "Región anterior distinta de La Araucanía."}
    if row["subject"] is None:
        return {"estado": "revisar", "motivo": "No tiene identidad vinculada."}
    matches = [item for item in communes if item["id_region"] == 9 and normalized(item["nombre"]) == normalized(row["ciudad"])]
    if len(matches) != 1:
        return {"estado": "revisar", "motivo": "Ciudad vacía, sin coincidencia exacta o ambigua."}
    return {"estado": "vincular", "id_comuna": matches[0]["id_comuna"], "comuna": matches[0]["nombre"]}


def reconcile(repository, communes, *, apply=False):
    identity = repository.identity_column
    with repository.connect() as connection:
        if not apply:
            connection.execute("SET TRANSACTION READ ONLY")
        join = " LEFT JOIN auth_users.identidad i ON i.id_usuario=u.id_usuario" if repository.progressive else ""
        rows = connection.execute(f"SELECT u.id_usuario,u.ciudad,{identity} AS subject,p.id_region_interes,p.id_comuna_interes FROM {repository.table} u{join} LEFT JOIN auth_users.perfil_comun p ON p.supabase_user_id={identity} ORDER BY u.id_usuario").fetchall()
        report = []
        for row in rows:
            decision = classify(row, communes)
            result = {**decision, "aplicado": False}
            if apply and decision["estado"] == "vincular":
                # Lock and compare the old city before assigning; never overwrite a selected commune.
                current = connection.execute(f"SELECT ciudad FROM {repository.table} WHERE id_usuario=%s FOR UPDATE", (row["id_usuario"],)).fetchone()
                if current is None or current["ciudad"] != row["ciudad"]:
                    result.update(estado="revisar", motivo="La ciudad cambió durante la revisión.")
                else:
                    updated = connection.execute("INSERT INTO auth_users.perfil_comun(supabase_user_id,id_region_interes,id_comuna_interes) VALUES(%s,9,%s) ON CONFLICT(supabase_user_id) DO UPDATE SET id_region_interes=9,id_comuna_interes=EXCLUDED.id_comuna_interes WHERE auth_users.perfil_comun.id_comuna_interes IS NULL AND (auth_users.perfil_comun.id_region_interes IS NULL OR auth_users.perfil_comun.id_region_interes=9) RETURNING id_comuna_interes", (row["subject"], decision["id_comuna"])).fetchone()
                    result["aplicado"] = updated is not None
            report.append(result)
        return report


def main():
    import httpx
    from app.infrastructure.persistence.local_users import PostgresUsers
    from backend.service_runtime.settings import service_url
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Vincular solo coincidencias exactas; sin esta opción solo informa.")
    args = parser.parse_args()
    try:
        url = service_url("LISTADO_UPSTREAM_URL", docker_hosts=("listado-applications",))
        with httpx.Client(timeout=10, trust_env=False, follow_redirects=False) as client:
            response = client.get(url + "/api/regiones/9/comunas")
            response.raise_for_status()
            communes = response.json()
        if not isinstance(communes, list) or not communes or any(type(item.get("id_comuna")) is not int or item.get("id_region") != 9 or not isinstance(item.get("nombre"), str) for item in communes):
            raise ValueError("Catálogo no válido")
        report = reconcile(PostgresUsers(), communes, apply=args.apply)
        counts = {state: sum(row["estado"] == state for row in report)
                  for state in ("conservar", "revisar", "vincular")}
        print(json.dumps({"modo": "aplicar" if args.apply else "solo revisión", "conteos": counts,
                          "aplicados": sum(row["aplicado"] for row in report)}, ensure_ascii=False))
    except Exception:
        print("No se pudo completar la revisión. Verifica el entorno de Auth y el catálogo de comunas.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
