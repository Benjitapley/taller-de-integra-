from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import pytest

_spec = spec_from_file_location("interest_audit", Path(__file__).resolve().parents[1] / "scripts/reconcile_interest.py")
audit = module_from_spec(_spec)
_spec.loader.exec_module(audit)
CATALOG = [{"id_comuna":9101,"id_region":9,"nombre":"Temuco"},{"id_comuna":9114,"id_region":9,"nombre":"Pitrufquén"}]


@pytest.mark.parametrize("city,code", [("temuco",9101),("  TEMUCO  ",9101),("pitrufquen",9114)])
def test_exact_normalized_matches(city, code):
    row = {"ciudad":city,"subject":"synthetic","id_region_interes":None,"id_comuna_interes":None}
    assert audit.classify(row,CATALOG)["id_comuna"] == code


@pytest.mark.parametrize("changes", [{"ciudad":"Temuco centro"},{"ciudad":"Temuco o Pitrufquén"},{"ciudad":""},{"id_region_interes":8},{"subject":None}])
def test_ambiguous_unknown_and_foreign_data_stays_for_review(changes):
    row = {"ciudad":"temuco","subject":"synthetic","id_region_interes":None,"id_comuna_interes":None,**changes}
    assert audit.classify(row,CATALOG)["estado"] == "revisar"


def test_never_overwrites_selected_commune_and_rejects_duplicate_catalog_names():
    row = {"ciudad":"temuco","subject":"synthetic","id_region_interes":9,"id_comuna_interes":9114}
    assert audit.classify(row,CATALOG)["estado"] == "conservar"
    assert audit.classify({**row,"id_comuna_interes":None},CATALOG+[CATALOG[0]])["estado"] == "revisar"


def test_review_is_read_only_and_omits_personal_identifiers():
    from unittest.mock import MagicMock
    repository = MagicMock(table="auth_users.usuario", identity_column="u.supabase_user_id", progressive=False)
    connection = repository.connect.return_value.__enter__.return_value
    connection.execute.return_value.fetchall.return_value = [{
        "id_usuario": 77, "ciudad": "temuco", "subject": "fixture",
        "id_region_interes": None, "id_comuna_interes": None,
    }]
    report = audit.reconcile(repository, CATALOG)
    assert report == [{"estado": "vincular", "id_comuna": 9101, "comuna": "Temuco", "aplicado": False}]
    queries = [call.args[0] for call in connection.execute.call_args_list]
    assert queries[0] == "SET TRANSACTION READ ONLY"
    assert len(queries) == 2 and queries[1].startswith("SELECT ")
