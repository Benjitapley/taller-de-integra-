"""Verify numeric interest lookup and parameterized combined filters in both layouts."""
from contextlib import contextmanager
from unittest.mock import Mock
import pytest
from app.infrastructure.persistence.local_users import PostgresUsers


@pytest.mark.parametrize("progressive", [False, True])
def test_discovery_uses_saved_interest_and_literal_name_with_combined_filters(progressive):
    repository = object.__new__(PostgresUsers)
    repository.identity_column = "i.supabase_user_id" if progressive else "u.supabase_user_id"
    repository.select = "SELECT u.* FROM auth_users.usuario u"
    connection = Mock()
    connection.execute.return_value.fetchall.return_value = []
    @contextmanager
    def connect():
        yield connection
    repository.connect = connect
    assert repository.public_search({"id_comuna":9101,"comuna":"Temuco","consulta":"Camila%","edad_min":20,"edad_max":30,"ocupacion":"ESTUDIANTE","excluir_id":1}) == []
    sql, values = connection.execute.call_args.args
    assert "EXISTS (SELECT 1 FROM auth_users.perfil_comun" in sql
    assert f"p.supabase_user_id={repository.identity_column}" in sql
    assert "p.id_comuna_interes=%s" in sql
    assert "u.ciudad ILIKE %s" in sql
    assert "LOWER(BTRIM(u.ocupacion))=LOWER(%s)" in sql
    assert "Camila" not in sql and "Temuco" not in sql
    assert values == [9101, "%Camila\\%%", "%Camila\\%%", "%Camila\\%%", "%Camila\\%%", 20, 30, "ESTUDIANTE", 1]


def test_commune_only_upsert_includes_existing_region_before_conflict():
    repository=object.__new__(PostgresUsers)
    repository.progressive=False;repository.table='auth_users.usuario'
    current={'genero':'Mujer','id_region_interes':9,'id_comuna_interes':9101}
    connection=Mock();connection.execute.return_value.fetchone.side_effect=[{'id_usuario':7},current]
    @contextmanager
    def connect():
        yield connection
    repository.connect=connect
    repository.patch_canonical('synthetic',{'id_comuna_interes':9201},current)
    sql,values=connection.execute.call_args.args
    columns=sql.split('supabase_user_id,',1)[1].split(')',1)[0].split(',')
    inserted=dict(zip(columns,values[1:]))
    assert inserted=={'genero':'Mujer','id_region_interes':9,'id_comuna_interes':9201}
