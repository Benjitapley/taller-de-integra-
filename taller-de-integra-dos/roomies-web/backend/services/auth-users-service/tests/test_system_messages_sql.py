"""Canal del sistema contra PostgreSQL efímero; ejecutar run_administration_sql.py."""
import os
from pathlib import Path
from uuid import uuid4

import psycopg
from psycopg.rows import dict_row
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.api.routes import local_users as routes
from app.application.local_users import Users
from app.application.system_messages import administration_page
from app.infrastructure.persistence.local_users import PostgresUsers
from backend.service_runtime.contracts import RuleViolation
from backend.service_runtime.http import configure


@pytest.fixture(scope='module')
def database():
    dsn=os.environ.get('ADMINISTRATION_TEST_ADMIN_DSN')
    if not dsn: pytest.skip('Ejecutar run_administration_sql.py; no usar bases existentes.')
    root=Path(__file__).resolve().parents[3]
    with psycopg.connect(dsn,autocommit=True) as c:
        assert c.execute('SELECT current_database()').fetchone()[0]=='roomies_sprint2_disposable'
        c.execute((root/'local_stack/bootstrap.sql').read_text(encoding='utf-8'))
        c.execute((Path(__file__).resolve().parents[1]/'migrations/003_administration_read.up.sql').read_text(encoding='utf-8'))
    return dsn


@pytest.fixture
def scenario(database):
    with psycopg.connect(database,autocommit=True,row_factory=dict_row) as c:
        c.execute('TRUNCATE auth_users.administracion_lectura,auth_users.notificacion,auth_users.usuario RESTART IDENTITY CASCADE')
        for identifier in [1,2]:
            c.execute("INSERT INTO auth_users.usuario(id_usuario,supabase_user_id,nombre,fecha_nacimiento) VALUES(%s,%s,%s,'2000-01-01')",(identifier,uuid4(),f'Persona {identifier}'))
        yield c,PostgresUsers()


def event(repo,actor,reference,state='Resuelto'):
    data={'id_usuario':actor,'tipo':'reporte_actualizado','referencia_id':reference,'estado':state,'event_key':f'reporte_actualizado:{reference}'}
    assert repo.notify(data)
    return data


def test_only_terminal_results_are_private_and_delivered_once(scenario):
    c,repo=scenario
    data=event(repo,1,1)
    assert repo.notify(data)
    assert not repo.notify({**data,'id_usuario':2})
    event(repo,1,2,'Descartado');event(repo,1,3,'En_Revision');event(repo,2,4)
    page=administration_page(repo,1,30,None)
    assert page['no_leidos']==2 and len(page['items'])==2
    assert {row['id_reporte'] for row in page['items']}=={1,2}
    assert set(page['items'][0])=={'id_mensaje','id_reporte','resultado','texto','fecha','leido'}
    assert 'descartamos' in page['items'][0]['texto']
    assert len(administration_page(repo,2,30,None)['items'])==1
    ids=[row['id_mensaje'] for row in page['items']]
    assert repo.read_administration_messages(1,ids)=={'leidos':ids}
    assert repo.read_administration_messages(1,ids)=={'leidos':ids}
    assert administration_page(repo,1,30,None)['no_leidos']==0
    assert administration_page(repo,2,30,None)['no_leidos']==1


def test_foreign_or_mixed_read_does_not_mark_any_message(scenario):
    c,repo=scenario
    event(repo,1,1);event(repo,2,2)
    mine=administration_page(repo,1,30,None)['items'][0]['id_mensaje']
    foreign=administration_page(repo,2,30,None)['items'][0]['id_mensaje']
    with pytest.raises(RuleViolation) as error: repo.read_administration_messages(1,[mine,foreign])
    assert error.value.status==404
    assert administration_page(repo,1,30,None)['no_leidos']==1
    with pytest.raises(RuleViolation): repo.read_administration_messages(1,[99999])


def test_pages_and_cursors_are_bound_to_recipient(scenario):
    c,repo=scenario
    for identifier in range(1,66): event(repo,1,identifier)
    seen=[];cursor=None
    while True:
        page=administration_page(repo,1,20,cursor)
        seen.extend(row['id_mensaje'] for row in page['items'])
        cursor=page['siguiente_cursor']
        if cursor is None:break
        with pytest.raises(RuleViolation): administration_page(repo,2,20,cursor)
    assert len(seen)==len(set(seen))==65 and seen==sorted(seen,reverse=True)
    with pytest.raises(RuleViolation): administration_page(repo,1,20,'invalid')


def test_delayed_commit_still_appears_unread(scenario,database):
    c,repo=scenario
    with psycopg.connect(database) as delayed:
        delayed.execute("INSERT INTO auth_users.notificacion(id_usuario,event_key,tipo,referencia_id,estado) VALUES(1,'reporte_actualizado:1','reporte_actualizado',1,'Resuelto')")
        event(repo,1,2)
        page=administration_page(repo,1,30,None)
        repo.read_administration_messages(1,[page['items'][0]['id_mensaje']])
        delayed.commit()
    page=administration_page(repo,1,30,None)
    assert page['no_leidos']==1
    assert next(row for row in page['items'] if row['id_reporte']==1)['leido'] is False


def test_http_requires_session_uses_own_identity_and_has_no_send_endpoint(scenario):
    c,repo=scenario
    event(repo,1,1);event(repo,2,2)
    subjects=c.execute('SELECT supabase_user_id FROM auth_users.usuario ORDER BY id_usuario').fetchall()
    app=FastAPI();configure(app);app.include_router(routes.router)
    app.dependency_overrides[routes.users]=lambda:Users(repo)
    with TestClient(app) as web:
        assert web.get('/api/administracion/avisos').status_code==401
        app.dependency_overrides[routes.identity]=lambda:(subjects[0]['supabase_user_id'],True)
        page=web.get('/api/administracion/avisos').json()
        assert page['no_leidos']==1 and page['items'][0]['id_reporte']==1
        assert web.patch('/api/administracion/avisos/lectura',json={'ids':[page['items'][0]['id_mensaje']],'id_usuario':2}).status_code==422
        assert web.patch('/api/administracion/avisos/lectura',json={'ids':[1,1]}).status_code==422
        assert web.patch('/api/administracion/avisos/lectura',json={'ids':[2]}).status_code==404
        assert web.post('/api/administracion/avisos',json={'texto':'Intento'}).status_code==405
        assert web.patch('/api/administracion/avisos/lectura',json={'ids':[page['items'][0]['id_mensaje']]}).status_code==200
        assert web.get('/api/administracion/avisos').json()['no_leidos']==0


def test_migration_rollback_keeps_original_notices(scenario):
    c,repo=scenario
    event(repo,1,1)
    first=administration_page(repo,1,30,None)
    repo.read_administration_messages(1,[first['items'][0]['id_mensaje']])
    directory=Path(__file__).resolve().parents[1]/'migrations'
    c.execute((directory/'003_administration_read.down.sql').read_text(encoding='utf-8'))
    assert c.execute('SELECT count(*) AS total FROM auth_users.notificacion').fetchone()['total']==1
    c.execute((directory/'003_administration_read.up.sql').read_text(encoding='utf-8'))
    assert administration_page(repo,1,30,None)['no_leidos']==1
