"""SQL exclusivamente en listado_applications; todas las entradas parametrizadas."""
from contextlib import contextmanager
import re
import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from backend.service_runtime.settings import database_url, persistence_layout
from backend.service_runtime.contracts import RuleViolation
from app.domain.publications import validate_origin_edit
from app.infrastructure.admissions import AdmissionsRepository

SELECT="""SELECT p.*,COALESCE((SELECT m.oculta FROM listado_applications.publicacion_moderacion m WHERE m.id_publicacion=p.id_publicacion),false) AS oculta_por_moderacion,(SELECT i.url FROM listado_applications.imagen_publicacion i
 WHERE i.id_publicacion=p.id_publicacion ORDER BY i.orden,i.id_imagen LIMIT 1) AS imagen
 ,COALESCE((SELECT jsonb_agg(jsonb_build_object('id_imagen',i.id_imagen,'url',i.url,'orden',i.orden) ORDER BY i.orden,i.id_imagen)
 FROM listado_applications.imagen_publicacion i WHERE i.id_publicacion=p.id_publicacion),'[]'::jsonb) AS imagenes
 ,(SELECT count(*) FROM listado_applications.admision_reserva r JOIN listado_applications.admision_operacion o USING(id_operacion)
 WHERE o.id_publicacion=p.id_publicacion AND r.estado='Reservada') AS cupos_reservados
 ,(SELECT nombre FROM listado_applications.region r WHERE r.id_region=p.id_region) AS nombre_region
 ,(SELECT nombre FROM listado_applications.comuna c WHERE c.id_comuna=p.id_comuna) AS nombre_comuna
 FROM listado_applications.publicacion p"""

VACANCIES="GREATEST(0,p.cupos_totales-p.ocupacion_confirmada-(SELECT count(*) FROM listado_applications.admision_reserva r JOIN listado_applications.admision_operacion o USING(id_operacion) WHERE o.id_publicacion=p.id_publicacion AND r.estado='Reservada'))"

APPLICATION_OPERATION=""" LEFT JOIN LATERAL (SELECT estado,jsonb_strip_nulls(jsonb_build_object(
 'id_operacion',id_operacion,'estado',estado,'codigo_error',codigo_error)) AS operacion
 FROM listado_applications.admision_operacion o WHERE o.id_postulacion=a.id_postulacion
 ORDER BY creado_en DESC,id_operacion DESC LIMIT 1) op ON true """


class PostgresPublications:
    def __init__(self):
        self.connection=None
        self.progressive = persistence_layout() == "haycupo-v1"
        self.select = SELECT
        if self.progressive:
            self.select = SELECT.replace("SELECT p.*,", "SELECT p.*,m.fecha_publicacion,") + " LEFT JOIN listado_applications.publicacion_metadata m USING(id_publicacion)"

    def connect(self):
        return psycopg.connect(database_url("LISTADO_DATABASE_URL","sql_listado_applications"),row_factory=dict_row,connect_timeout=3,prepare_threshold=None)

    @contextmanager
    def transaction(self):
        with self.connect() as connection:
            self.connection=connection
            try: yield self
            finally: self.connection=None

    def query(self,sql,params=(),many=False):
        if self.progressive:
            sql = re.sub(r"\blistado_applications\.(publicacion|imagen_publicacion)\b", r"haycupo.\1", sql)
        if self.connection is not None:
            cursor=self.connection.execute(sql,params)
            return cursor.fetchall() if many else cursor.fetchone()
        with self.connect() as connection:
            cursor=connection.execute(sql,params)
            return cursor.fetchall() if many else cursor.fetchone()

    def publication(self,id,lock=False):
        row = self.query(self.select+" WHERE p.id_publicacion=%s"+(" FOR UPDATE OF p" if lock else ""),(id,))
        if row is not None and lock:
            # Read visibility after acquiring the publication lock: another moderation
            # transaction may have committed while this statement was waiting.
            state = self.query("SELECT oculta FROM listado_applications.publicacion_moderacion WHERE id_publicacion=%s", (id,))
            row['oculta_por_moderacion'] = state['oculta'] if state else False
        return row

    def report_target(self, publication_id):
        return self.query(
            """SELECT id_publicacion,id_usuario AS id_propietario,tipo,estado,cupos_totales
               FROM listado_applications.publicacion WHERE id_publicacion=%s""", (publication_id,),
        )

    def list_publications(self,filters,owner=None):
        where,params=[],[]
        if owner is not None:
            where.append("p.id_usuario=%s");params.append(owner)
        else:
            where.append("NOT EXISTS(SELECT 1 FROM listado_applications.publicacion_moderacion m WHERE m.id_publicacion=p.id_publicacion AND m.oculta)")
            where.extend(["p.estado IN ('Disponible','Activa')", "((p.tipo='Arrendador' AND p.ocupacion_confirmada IS NOT NULL AND " + VACANCIES + ">0) OR (p.tipo='Compartida' AND p.ocupacion_confirmada=0))"])
        for key,op,column in [("estado","=","estado"),("precio_min",">=","precio"),("precio_max","<=","precio"),("tipo_vivienda","=","tipo_vivienda"),("mascota","=","mascota"),("categoria","=","categoria"),("id_region","=","id_region"),("id_comuna","=","id_comuna")]:
            if filters.get(key) is not None:
                where.append(f"p.{column}{op}%s");params.append(filters[key])
        for key, op in (("cupos_min", ">="), ("cupos_disponibles", "=")):
            if filters.get(key) is not None:
                where.append(f"{VACANCIES}{op}%s");params.append(filters[key])
        if filters.get("consulta"):
            value=filters["consulta"].replace("\\","\\\\").replace("%","\\%").replace("_","\\_")
            where.append("(p.titulo ILIKE %s OR p.ubicacion ILIKE %s OR p.descripcion ILIKE %s)");params.extend(["%"+value+"%"]*3)
        date_column = "m.fecha_publicacion" if self.progressive else "p.fecha_publicacion"
        if filters.get("after"):
            where.append(f"({date_column},p.id_publicacion)<(%s,%s)");params.extend(filters["after"])
        condition=" WHERE "+" AND ".join(where) if where else ""
        params.append(filters.get("limite",21))
        select = self.select
        if owner is not None:
            select = select.replace("SELECT p.*,", """SELECT p.*,
                (SELECT a.id_arriendo FROM listado_applications.postulacion a
                 WHERE a.id_publicacion=p.id_publicacion AND a.estado='Aceptada'
                   AND a.id_arriendo IS NOT NULL
                 ORDER BY a.id_postulacion LIMIT 1) AS id_arriendo,""", 1)
        return self.query(select+condition+f" ORDER BY {date_column} DESC,p.id_publicacion DESC LIMIT %s",params,True)

    def publication_rental(self, publication_id):
        row = self.query("""SELECT id_arriendo FROM listado_applications.postulacion
            WHERE id_publicacion=%s AND estado='Aceptada' AND id_arriendo IS NOT NULL
            ORDER BY id_postulacion LIMIT 1""", (publication_id,))
        return row["id_arriendo"] if row else None

    def moderation_contexts(self, ids=None, search=None):
        condition, params = ("p.id_publicacion=ANY(%s)", [ids]) if ids is not None else ("p.titulo ILIKE %s", ["%"+search.replace("\\","\\\\").replace("%","\\%").replace("_","\\_")+"%"])
        rows = self.query(self.select+" WHERE "+condition+" ORDER BY p.id_publicacion LIMIT 100", params, True)
        result=[]
        for row in rows:
            history=self.query("SELECT id_actuacion,id_administrador,id_reporte,oculta_anterior,oculta_nueva,motivo,fecha FROM listado_applications.moderacion_historial WHERE id_publicacion=%s ORDER BY id_actuacion DESC LIMIT 50",(row['id_publicacion'],),True)
            result.append({"id_publicacion":row['id_publicacion'],"titulo":row['titulo'],"descripcion":row['descripcion'],"id_propietario":row['id_usuario'],"precio":int(row['precio']),"ubicacion":row['ubicacion'],"estado":row['estado'],"oculta":row['oculta_por_moderacion'],"historial":history})
        return result

    def moderate(self, id, administrator, data, operation):
        with self.transaction():
            self.query("SELECT pg_advisory_xact_lock(hashtextextended(%s,0))",(f"moderacion:{operation}",))
            row=self.publication(id,lock=True)
            if row is None: raise RuleViolation("Publicación no encontrada.",404)
            replay=self.query("SELECT * FROM listado_applications.moderacion_historial WHERE id_operacion=%s",(operation,))
            if replay:
                expected={"id_publicacion":id,"id_administrador":administrator,"id_reporte":data.id_reporte,"oculta_anterior":data.oculta_esperada,"oculta_nueva":data.oculta,"motivo":data.motivo}
                if any(replay[key]!=value for key,value in expected.items()): raise RuleViolation("La clave corresponde a otra medida.",409)
                return {"id_publicacion":id,"id_actuacion":replay['id_actuacion'],"oculta":replay['oculta_nueva']}
            current=row['oculta_por_moderacion']
            if current!=data.oculta_esperada or current==data.oculta: raise RuleViolation("La visibilidad cambió. Actualiza antes de decidir.",409)
            self.query("INSERT INTO listado_applications.publicacion_moderacion(id_publicacion,oculta) VALUES(%s,%s) ON CONFLICT(id_publicacion) DO UPDATE SET oculta=EXCLUDED.oculta,actualizada_en=clock_timestamp() RETURNING id_publicacion",(id,data.oculta))
            audit=self.query("INSERT INTO listado_applications.moderacion_historial(id_operacion,id_publicacion,id_administrador,id_reporte,oculta_anterior,oculta_nueva,motivo) VALUES(%s,%s,%s,%s,%s,%s,%s) RETURNING id_actuacion",(operation,id,administrator,data.id_reporte,current,data.oculta,data.motivo))
            return {"id_publicacion":id,"id_actuacion":audit['id_actuacion'],"oculta":data.oculta}

    def viewer_application(self, publication_id, user_id):
        return self.query("""SELECT id_postulacion,estado FROM listado_applications.postulacion
            WHERE id_publicacion=%s AND id_usuario=%s
            ORDER BY fecha_postulacion DESC,id_postulacion DESC LIMIT 1""", (publication_id, user_id))

    def regions(self):
        return self.query("SELECT id_region,nombre FROM listado_applications.region ORDER BY id_region",many=True)

    def communes(self,region):
        if not self.query("SELECT id_region FROM listado_applications.region WHERE id_region=%s",(region,)):
            raise RuleViolation("La región no existe.",404)
        return self.query("SELECT id_comuna,id_region,nombre FROM listado_applications.comuna WHERE id_region=%s ORDER BY nombre,id_comuna",(region,),True)

    def validate_location(self,region,commune):
        if not self.query("SELECT id_comuna FROM listado_applications.comuna WHERE id_region=%s AND id_comuna=%s",(region,commune)):
            raise RuleViolation("La comuna no pertenece a la región indicada.")

    def location(self, region, commune):
        row = self.query("""SELECT c.nombre AS comuna, r.nombre AS region
            FROM listado_applications.comuna c JOIN listado_applications.region r USING(id_region)
            WHERE c.id_region=%s AND c.id_comuna=%s""", (region, commune))
        if row is None:
            raise RuleViolation("La comuna no pertenece a la región indicada.")
        return f"{row['comuna']}, {row['region']}"

    def create(self,owner,data):
        data={**data,"ocupacion_confirmada":0,"version_ocupacion":0}
        if "reglas" in data: data={**data,"reglas":Jsonb(data["reglas"])}
        if self.progressive: data = {**data, "estado": "Disponible"}
        columns=tuple(data)
        id = self.query("INSERT INTO listado_applications.publicacion (id_usuario,"+",".join(columns)+") VALUES ("+",".join(["%s"]*(len(columns)+1))+") RETURNING id_publicacion",(owner,*data.values()))["id_publicacion"]
        if self.progressive:
            self.query("INSERT INTO listado_applications.publicacion_metadata(id_publicacion) VALUES(%s) RETURNING id_publicacion", (id,))
        return id

    def update(self,id,data):
        if self.connection is None:
            with self.transaction(): return self.update(id,data)
        previous=self.publication(id,lock=True)
        if previous is None: raise RuleViolation("Publicación no encontrada.",404)
        validate_origin_edit(previous, data)
        if data.get("cupos_totales",previous["cupos_totales"])!=previous["cupos_totales"]:
            if AdmissionsRepository(self).busy(id):
                raise RuleViolation("Hay una incorporación pendiente; no puedes cambiar capacidad.",409)
            # shortcut: capacidad con residentes se coordinará con Convivencia en C04.
            if previous["estado"]=="Activa" or previous["ocupacion_confirmada"] not in (0,):
                raise RuleViolation("Cambiar capacidad con residentes requiere coordinación con Convivencia.",409)
            data={**data,"version_capacidad":previous["version_capacidad"]+1}
        if "reglas" in data: data={**data,"reglas":Jsonb(data["reglas"])}
        self.query("UPDATE listado_applications.publicacion SET "+",".join(k+"=%s" for k in data)+" WHERE id_publicacion=%s RETURNING id_publicacion",(*data.values(),id))

    def close(self,id):
        self.query("UPDATE listado_applications.publicacion SET estado='Cerrada',version_capacidad=version_capacidad+1 WHERE id_publicacion=%s AND estado<>'Cerrada' RETURNING id_publicacion",(id,))
        cancelled = self.query("""UPDATE listado_applications.postulacion
            SET estado='Cancelada',motivo='Cierre de publicación',actualizada_en=clock_timestamp()
            WHERE id_publicacion=%s AND estado IN ('Pendiente','Preseleccionada')
            RETURNING id_postulacion,id_usuario,estado""", (id,), many=True)
        for application in cancelled:
            self.event(application)

    def record_occupancy_event(self, publication, version, key, payload):
        inserted = self.query(
            """INSERT INTO listado_applications.ocupacion_evento
               (id_operacion,id_publicacion,version_ocupacion,contenido)
               VALUES (%s,%s,%s,%s) ON CONFLICT DO NOTHING RETURNING id_operacion""",
            (key, publication, version, Jsonb(payload)),
        )
        if inserted:
            return True
        existing = self.query(
            """SELECT id_operacion,id_publicacion,version_ocupacion,contenido
               FROM listado_applications.ocupacion_evento
               WHERE id_operacion=%s OR (id_publicacion=%s AND version_ocupacion=%s)
               ORDER BY (id_operacion=%s) DESC LIMIT 1""",
            (key, publication, version, key),
        )
        if (existing and existing["id_operacion"] == key and existing["id_publicacion"] == publication
                and existing["version_ocupacion"] == version and existing["contenido"] == payload):
            return False
        raise RuleViolation("La clave o versión de ocupación corresponde a otros datos.", 409)

    def has_applications(self,id):
        return self.query("SELECT 1 FROM listado_applications.postulacion WHERE id_publicacion=%s LIMIT 1",(id,)) is not None

    def delete_publication(self,id):
        if self.connection is None:
            with self.transaction(): return self.delete_publication(id)
        self.query("""INSERT INTO listado_applications.publication_image_cleanup(object_path)
            SELECT object_path FROM listado_applications.imagen_publicacion
            WHERE id_publicacion=%s AND bucket='publicaciones' AND object_path IS NOT NULL
            ON CONFLICT DO NOTHING RETURNING object_path""",(id,),many=True)
        self.query("DELETE FROM listado_applications.imagen_publicacion WHERE id_publicacion=%s RETURNING id_imagen",(id,),many=True)
        return self.query("DELETE FROM listado_applications.publicacion WHERE id_publicacion=%s RETURNING id_publicacion",(id,))

    def update_occupancy(self,id,count,version):
        return self.query("UPDATE listado_applications.publicacion SET ocupacion_confirmada=%s,version_ocupacion=%s,estado=CASE WHEN estado='Cerrada' THEN estado WHEN %s>0 THEN 'Activa' ELSE 'Disponible' END WHERE id_publicacion=%s RETURNING id_publicacion",(count,version,count,id))

    def images(self,id):
        return self.query("SELECT id_imagen,url,orden FROM listado_applications.imagen_publicacion WHERE id_publicacion=%s ORDER BY orden,id_imagen",(id,),True)

    def image(self,id,reference,orden):
        return self.query("INSERT INTO listado_applications.imagen_publicacion (id_publicacion,url,orden) VALUES (%s,%s,%s) RETURNING id_imagen,url,orden",(id,reference,orden))

    def order_image(self,id,image_id,orden):
        self.query("UPDATE listado_applications.imagen_publicacion SET orden=%s WHERE id_publicacion=%s AND id_imagen=%s RETURNING id_imagen",(orden,id,image_id))

    def remove_image(self,id,image_id):
        return self.query("DELETE FROM listado_applications.imagen_publicacion WHERE id_publicacion=%s AND id_imagen=%s RETURNING url",(id,image_id))

    def postulate(self,id,user_id,motive=""):
        try:
            return self.query("INSERT INTO listado_applications.postulacion (id_publicacion,id_usuario,motivo_postulante) VALUES (%s,%s,%s) RETURNING *",(id,user_id,motive))
        except psycopg.errors.UniqueViolation:
            raise RuleViolation("Ya existe una postulación vigente.",409) from None

    def application(self,id,lock=False):
        return self.query("SELECT * FROM listado_applications.postulacion WHERE id_postulacion=%s"+(" FOR UPDATE" if lock else ""),(id,))

    def applications(self,owner=None,publication=None,limit=100,after=None,state=None):
        conditions = ["a.id_usuario=%s" if owner is not None else "a.id_publicacion=%s"]
        params = [owner if owner is not None else publication]
        if state is not None:
            conditions.append("a.estado=%s")
            params.append(state)
        if after is not None:
            conditions.append("(a.fecha_postulacion,a.id_postulacion)<(%s,%s)")
            params.extend(after)
        params.append(limit)
        fields = "a.*,op.operacion,COALESCE(op.estado='Pendiente',false) AS incorporacion_pendiente"
        if owner is not None:
            fields += ",p.titulo,p.estado AS estado_publicacion"
        join = " JOIN listado_applications.publicacion p USING (id_publicacion)" if owner is not None else ""
        return self.query("SELECT "+fields+" FROM listado_applications.postulacion a"+join+APPLICATION_OPERATION+" WHERE "+" AND ".join(conditions)+" ORDER BY a.fecha_postulacion DESC,a.id_postulacion DESC LIMIT %s",tuple(params),True)

    def change(self,id,state,reason):
        return self.query("UPDATE listado_applications.postulacion SET estado=%s,motivo=%s,actualizada_en=clock_timestamp() WHERE id_postulacion=%s RETURNING *",(state,reason,id))

    def event(self,application):
        key=f"postulacion:{application['id_postulacion']}:{application['estado']}"
        self.query("INSERT INTO listado_applications.outbox (event_key,id_usuario,referencia_id,estado) VALUES (%s,%s,%s,%s) ON CONFLICT DO NOTHING RETURNING event_key",(key,application["id_usuario"],application["id_postulacion"],application["estado"]))

    def pending_events(self):
        return self.query("SELECT event_key,id_usuario,referencia_id,estado FROM listado_applications.outbox WHERE NOT enviado AND proximo_intento <= clock_timestamp() ORDER BY proximo_intento,event_key LIMIT 50",many=True)

    def defer_notification(self, key, delay):
        self.query(
            """UPDATE listado_applications.outbox
               SET proximo_intento=clock_timestamp() + %s * interval '1 second'
               WHERE event_key=%s AND NOT enviado RETURNING event_key""",
            (delay, key),
        )

    def delivered(self,key):
        self.query("UPDATE listado_applications.outbox SET enviado=TRUE WHERE event_key=%s RETURNING event_key",(key,))

    def count(self,owner=None):
        where=" WHERE id_usuario=%s" if owner is not None else ""
        return self.query("SELECT count(*) AS total FROM listado_applications.publicacion"+where,(owner,) if owner is not None else ())["total"]

    def admin_list(self,limit,page):
        return self.query(self.select+" ORDER BY p.id_publicacion DESC LIMIT %s OFFSET %s",(limit+1,(page-1)*limit),True)
