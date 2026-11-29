"""Next/BFF reales sobre los servicios y SQL efímeros de run_c03; sin dotenv."""
from contextlib import ExitStack
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
from uuid import uuid4
import httpx


def exercise(root, clean, identity, gateway, database, people, port, reports=False, manual=False, restart_convivencia=None):
    project = root / "frontend-next"
    isolated = Path(tempfile.mkdtemp(prefix=".proxy-test-112-", dir=project))
    node = shutil.which("node")
    if node is None:
        raise AssertionError("Falta Node para comprobar Next/BFF reales.")
    linked = False
    process = None
    try:
        for name in ("next.config.ts", "package.json", "tsconfig.json", "src", "public"):
            source = project / name
            if source.is_dir(): shutil.copytree(source, isolated / name)
            else: shutil.copy2(source, isolated / name)
        subprocess.run([node, "-e", "require('fs').symlinkSync(process.argv[1],process.argv[2],process.platform==='win32'?'junction':'dir')", str(project / "node_modules"), str(isolated / "node_modules")], check=True)
        linked = True
        base = f"http://127.0.0.1:{port}"
        env = {**clean, "NODE_ENV":"development", "NEXT_TELEMETRY_DISABLED":"1", "ROOMIES_LOCAL_MODE":"1",
               "ROOMIES_RUNTIME_MODE":"disposable", "WEB_AUTH_ENABLED":"true", "WEB_AUTH_PROVIDER":"supabase", "WEB_PROFILE_CONTRACT":"v1", "WEB_REPORTES_ENABLED":"true" if reports else "false",
               "WEB_AUTH_ORIGIN":base, "WEB_AUTH_FASTAPI_ORIGIN":gateway, "FASTAPI_ORIGIN":gateway,
               "WEB_SUPABASE_ORIGIN":identity.origin, "WEB_SUPABASE_PUBLISHABLE_KEY":identity.publishable_key}
        with (isolated / "next.log").open("wb") as log, ExitStack() as clients:
            process = subprocess.Popen([node, str(project / "node_modules/next/dist/bin/next"), "dev", "--hostname", "127.0.0.1", "--port", str(port)], cwd=isolated, env=env, stdin=subprocess.DEVNULL, stdout=log, stderr=log, creationflags=subprocess.CREATE_NO_WINDOW if os.name=="nt" else 0)
            owner, applicant, stranger, second_applicant, third_applicant, review_applicant = [clients.enter_context(httpx.Client(base_url=base,timeout=30,trust_env=False,headers={"Origin":base,"X-Haycupo-CSRF":"1"})) for _ in range(6)]
            for _ in range(100):
                if process.poll() is not None: raise AssertionError("No arrancó Next aislado: "+(isolated/"next.log").read_text(errors="replace")[-2000:])
                try:
                    if owner.get("/").status_code == 200: break
                except httpx.HTTPError: pass
                time.sleep(.3)
            else: raise AssertionError("Next no estuvo listo a tiempo.")

            def request(client,method,path,expected=(200,),**kwargs):
                response=client.request(method,path,**kwargs)
                assert response.status_code in expected,(method,path,response.status_code,response.text[:500])
                return response

            for client,index in zip((owner,applicant,stranger),(11,12,13)):
                request(client,"POST","/web-api/auth/login",json={"correo":f"c03-{index}@example.com","contrasena":"Synthetic-password-123"})
                assert request(client,"GET","/web-api/auth/sesion").json()["authenticated"] is True
            for client,index in ((second_applicant,14),(third_applicant,15)):
                request(client,"POST","/web-api/auth/login",json={"correo":f"c03-{index}@example.com","contrasena":"Synthetic-password-123"})
                assert request(client,"GET","/web-api/auth/sesion").json()["authenticated"] is True
            request(review_applicant,"POST","/web-api/auth/login",json={"correo":"c03-13@example.com","contrasena":"Synthetic-password-123"})
            assert request(review_applicant,"GET","/web-api/auth/sesion").json()["authenticated"] is True
            # SCRUM-111: Next/BFF/Gateway/Auth/SQL reales, identidad y Storage HTTP ficticios.
            from io import BytesIO
            from PIL import Image
            content=BytesIO();Image.new("RGB",(2,2)).save(content,format="PNG")
            initial=request(owner,"GET","/web-api/perfil").json()
            assert initial["contrato_perfil"]=="v1"
            request(owner,"PATCH","/web-api/perfil",json={"ocupacion":"Trabajador","genero":"Otro","id_region_interes":9,"id_comuna_interes":9101})
            uploaded=request(owner,"PUT","/web-api/perfil/foto",files={"foto":("photo.png",content.getvalue(),"image/png")}).json()["foto_perfil"]
            previous=uploaded
            uploaded=request(owner,"PUT","/web-api/perfil/foto",files={"foto":("photo.png",content.getvalue(),"image/png")}).json()["foto_perfil"]
            assert uploaded != previous
            for _ in range(40):
                client_get=owner.get(previous)
                if client_get.status_code==404:break
                time.sleep(.2)
            else:raise AssertionError("La foto anterior no fue retirada")
            stale_access=owner.cookies.get("roomies_sb_dev_access")
            request(owner,"POST","/web-api/auth/logout",json={})
            with httpx.Client(base_url=base,timeout=30,trust_env=False,cookies={"roomies_sb_dev_access":stale_access}) as revoked:
                request(revoked,"GET","/web-api/perfil",(401,))
            request(owner,"POST","/web-api/auth/login",json={"correo":"c03-11@example.com","contrasena":"Synthetic-password-123"})
            assert request(owner,"GET","/web-api/perfil").json()["foto_perfil"]==uploaded
            request(owner,"PATCH","/web-api/perfil",(422,),json={"nombre":"Ajeno"})
            request(owner,"PATCH","/web-api/perfil",(422,),json={"id_comuna_interes":13101})
            request(stranger,"GET","/web-api/perfil")
            assert request(stranger,"GET","/web-api/perfil").json()["foto_perfil"]!=uploaded
            request(owner,"PATCH","/web-api/perfil",json={"genero":None,"sobre_mi":None})
            print("PASS SCRUM-111: rutas finales; PATCH; foto/logout/login; aislamiento; SQL real; identidad y Storage ficticios",flush=True)
            form={"titulo":"Arriendo D02 integrado","descripcion":"Prueba local con SQL efímero","ubicacion":"Temuco","precio":"150000","cupos_totales":"1","tipo":"Arrendador","categoria":"ofrezco","tipo_vivienda":"habitacion","mascota":"no","id_region":"9","id_comuna":"9101"}
            publication=request(owner,"POST","/web-api/publicaciones",(201,),files=[(k,(None,v)) for k,v in form.items()],headers={"Idempotency-Key":str(uuid4())}).json()["id_publicacion"]
            motive="Busco un lugar estable cerca de mis estudios y puedo compartir la convivencia."
            withdrawn=request(applicant,"POST","/web-api/postulaciones",(201,),json={"publicacion":publication,"motivo_postulante":motive}).json()["id_postulacion"]
            for _ in range(2):
                cancelled=request(applicant,"POST","/web-api/postulaciones",json={"retiro":withdrawn}).json()
                assert cancelled["estado"]=="Cancelada"
            application=request(applicant,"POST","/web-api/postulaciones",(201,),json={"publicacion":publication,"motivo_postulante":motive}).json()["id_postulacion"]
            rows=request(owner,"GET",f"/web-api/postulaciones?publicacion={publication}").json()
            assert rows["items"][0]["id_postulacion"]==application and rows["siguiente_cursor"] is None
            assert rows["items"][0]["motivo_postulante"]==motive
            request(stranger,"PATCH","/web-api/postulaciones",(403,),json={"id":application,"estado":"Preseleccionada"})
            other=request(stranger,"POST","/web-api/postulaciones",(201,),json={"publicacion":publication,"motivo_postulante":"También me interesa el lugar."}).json()["id_postulacion"]
            rejected=request(owner,"PATCH","/web-api/postulaciones",json={"id":other,"estado":"Rechazada","motivo":"Otra alternativa"}).json()
            assert rejected["estado"]=="Rechazada" and rejected["motivo"]=="Otra alternativa"
            request(owner,"PATCH","/web-api/postulaciones",json={"id":application,"estado":"Preseleccionada"})
            key=str(uuid4())
            request(owner,"PATCH","/web-api/postulaciones",(200,202),json={"id":application,"estado":"Aceptada"},headers={"Idempotency-Key":key})
            for _ in range(80):
                result=request(owner,"GET",f"/web-api/postulaciones/{application}").json()
                if result["estado"]=="Aceptada": break
                time.sleep(.25)
            else: raise AssertionError("No se confirmó la incorporación por BFF.")
            rental=request(applicant,"GET","/web-api/arriendos/mio").json()
            assert rental["id_arriendo"]==result["id_arriendo"] and rental["integrantes_activos"]==1 and rental["cupos_disponibles"]==0
            for _ in range(2):
                replay=request(owner,"PATCH","/web-api/postulaciones",json={"id":application,"estado":"Aceptada"},headers={"Idempotency-Key":key}).json()
                assert replay["id_arriendo"]==rental["id_arriendo"]
            assert database.execute("SELECT count(*) FROM convivencia_mensajeria.pertenencia WHERE id_usuario=%s AND estado='Activa'",(people[12]["business_id"],)).fetchone()[0]==1
            own=request(applicant,"GET","/web-api/postulaciones").json()["items"]
            assert own[0]["estado"]=="Aceptada" and own[0]["id_arriendo"]==rental["id_arriendo"] and own[0]["motivo_postulante"]==motive
            request(stranger,"GET",f"/web-api/postulaciones/{application}",(404,))
            request(stranger,"POST","/web-api/postulaciones",(409,),json={"publicacion":publication,"motivo_postulante":"Intento duplicado."})

            # Complete local browser-facing contract: two residents share persisted chat and tasks.
            shared_form={**form,"titulo":"Arriendo convivencia completo","cupos_totales":"2"}
            shared_pub=request(owner,"POST","/web-api/publicaciones",(201,),files=[(k,(None,v)) for k,v in shared_form.items()],headers={"Idempotency-Key":str(uuid4())}).json()["id_publicacion"]
            app_a=request(second_applicant,"POST","/web-api/postulaciones",(201,),json={"publicacion":shared_pub,"motivo_postulante":"Me interesa compartir este espacio."}).json()["id_postulacion"]
            app_b=request(third_applicant,"POST","/web-api/postulaciones",(201,),json={"publicacion":shared_pub,"motivo_postulante":"Busco convivir con otras personas."}).json()["id_postulacion"]
            for application_id in (app_a,app_b):
                request(owner,"PATCH","/web-api/postulaciones",json={"id":application_id,"estado":"Preseleccionada"})
                request(owner,"PATCH","/web-api/postulaciones",(200,202),json={"id":application_id,"estado":"Aceptada"},headers={"Idempotency-Key":str(uuid4())})
            rental_a=request(second_applicant,"GET","/web-api/arriendos/mio").json()
            rental_b=request(third_applicant,"GET","/web-api/arriendos/mio").json()
            assert rental_a["id_arriendo"]==rental_b["id_arriendo"] and rental_a["integrantes_activos"]==2
            chat_a=request(second_applicant,"GET","/web-api/conversaciones").json()["items"]
            chat_b=request(third_applicant,"GET","/web-api/conversaciones").json()["items"]
            conversation=next(item for item in chat_a if item["id_arriendo"]==rental_a["id_arriendo"])
            assert any(item["id_conversacion"]==conversation["id_conversacion"] for item in chat_b)
            client_id=str(uuid4())
            chat_path=f"/web-api/conversaciones/{conversation['id_conversacion']}/mensajes"
            first_message={"contenido":"Coordinemos la limpieza esta semana.","id_cliente":client_id}
            saved=request(second_applicant,"POST",chat_path,json=first_message).json()
            replay=request(second_applicant,"POST",chat_path,json=first_message).json()
            assert saved["id_mensaje"]==replay["id_mensaje"]
            request(third_applicant,"POST",chat_path,json={"contenido":"Me encargo del baño.","id_cliente":str(uuid4())})
            request(owner,"GET",f"/web-api/arriendos/{rental_a['id_arriendo']}/tareas",(403,))
            task=request(second_applicant,"POST",f"/web-api/arriendos/{rental_a['id_arriendo']}/tareas",(201,),json={"titulo":"Ordenar cocina","descripcion":"Después de la cena","id_asignado":people[15]["business_id"]}).json()
            assert task["id_creador"]==people[14]["business_id"] and task["puede_completar"] is False, (task, people[14]["business_id"], people[15]["business_id"])
            task_path=f"/web-api/tareas/{task['id_tarea']}"
            request(second_applicant,"PATCH",task_path,json={"id_asignado":None})
            task=request(second_applicant,"PATCH",task_path,json={"id_asignado":people[15]["business_id"]}).json()
            assert task["id_asignado"]==people[15]["business_id"]
            request(second_applicant,"PATCH",f"{task_path}/estado",(403,),json={"estado":"Completada"})
            if restart_convivencia and not manual:
                restart_convivencia()
            messages_response=second_applicant.get(chat_path)
            if messages_response.status_code != 200:
                upstream_path=chat_path.replace("/web-api", "/api")
                direct=httpx.get(gateway+upstream_path,headers={"Authorization":"Bearer "+people[14]["access_token"]},timeout=10,trust_env=False)
                print(f"CHAT READ DIAGNOSTIC: BFF={messages_response.status_code} {messages_response.text[:300]}; Gateway={direct.status_code} {direct.text[:500]}",flush=True)
            assert messages_response.status_code == 200,("GET",chat_path,messages_response.status_code,messages_response.text[:500])
            messages_a=messages_response.json()["items"]
            messages_b=request(third_applicant,"GET",chat_path).json()["items"]
            assert [m["id_mensaje"] for m in messages_a]==[m["id_mensaje"] for m in messages_b]
            assert all("id_cliente" not in message for message in messages_a), "El historial no debe exponer UUID de idempotencia al navegador."
            assert request(stranger,"GET",f"/web-api/arriendos/{rental_a['id_arriendo']}/tareas",(403,)).status_code==403
            completed=request(third_applicant,"PATCH",f"{task_path}/estado",json={"estado":"Completada"}).json()
            assert completed["estado"]=="Completada" and completed["puede_completar"] is False
            persisted=request(third_applicant,"GET",f"/web-api/arriendos/{rental_a['id_arriendo']}/tareas").json()
            assert persisted[0]["estado"]=="Completada"
            member_path=f"/web-api/arriendos/{rental_a['id_arriendo']}/integrantes/{people[14]['business_id']}"
            request(stranger,"DELETE",member_path,(403,))
            removed=request(owner,"DELETE",member_path).json()
            assert removed["estado"]=="Inactiva" and removed["integrantes_activos"]==1
            assert database.execute("SELECT estado FROM convivencia_mensajeria.pertenencia WHERE id_arriendo=%s AND id_usuario=%s",(rental_a["id_arriendo"],people[14]["business_id"])).fetchone()[0]=="Inactiva"
            request(second_applicant,"GET",chat_path,(403,))
            request(second_applicant,"GET",f"/web-api/arriendos/{rental_a['id_arriendo']}/tareas",(403,))
            remaining_rental=request(third_applicant,"GET","/web-api/arriendos/mio").json()
            assert remaining_rental["id_arriendo"]==rental_a["id_arriendo"] and remaining_rental["integrantes_activos"]==1
            assert database.execute("SELECT count(*) FROM convivencia_mensajeria.mensaje WHERE id_conversacion=%s AND id_cliente=%s",(conversation["id_conversacion"],client_id)).fetchone()[0]==1
            assert database.execute("SELECT estado FROM convivencia_mensajeria.tarea WHERE id_tarea=%s",(task["id_tarea"],)).fetchone()[0]=="Completada"
            if manual:
                # Leave one reviewable listing so the browser user can exercise the
                # owner's preselect/accept/reject flow instead of logging into two residents.
                review_form={**form,"titulo":"Demo local: revisa postulaciones","cupos_totales":"2"}
                review_files=[(key,(None,value)) for key,value in review_form.items()]
                review_files.append(("imagenes",("foto-demo.png",content.getvalue(),"image/png")))
                review_publication=request(owner,"POST","/web-api/publicaciones",(201,),files=review_files,headers={"Idempotency-Key":str(uuid4())}).json()["id_publicacion"]
                review_application=request(review_applicant,"POST","/web-api/postulaciones",(201,),json={"publicacion":review_publication,"motivo_postulante":"Me interesa este arriendo y puedo incorporarme pronto."}).json()["id_postulacion"]
            persistence = "misma base/servicio activo en modo manual" if manual else "tras reinicio PostgreSQL/Convivencia"
            print(f"PASS SCRUM-116 recorrido web: dos integrantes, chat idempotente/persistido, tareas y permisos {persistence}",flush=True)
            if reports:
                from web114 import exercise as exercise_reports
                exercise_reports(base,gateway,identity,people,database)
            print("PASS D02 web: tres sesiones; Next/BFF/Gateway/Auth/Listado/Convivencia reales; SQL temporal; proveedor de identidad simulado",flush=True)
            if manual:
                print(f"ROOMIES local disponible en {base}", flush=True)
                print(f"Demo pendiente: publicación {review_publication}, postulación {review_application}", flush=True)
                print("Admin de la publicación (puede preseleccionar, aceptar o rechazar):", flush=True)
                print("c03-11@example.com / Synthetic-password-123", flush=True)
                print("Postulante para probar el flujo desde el otro lado (sin otro arriendo activo):", flush=True)
                print("c03-13@example.com / Synthetic-password-123", flush=True)
                print("Integrantes del arriendo de convivencia:", flush=True)
                print("c03-14@example.com / Synthetic-password-123", flush=True)
                print("c03-15@example.com / Synthetic-password-123", flush=True)
                print("Todo vive en PostgreSQL/Storage temporal y solo en loopback. Ctrl+C detiene servicios y elimina la base.", flush=True)
                while True: time.sleep(1)
    finally:
        if process is not None and process.poll() is None:
            if os.name=="nt":
                subprocess.run(["taskkill","/PID",str(process.pid),"/T","/F"],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=20)
            else:
                process.terminate()
            process.wait(timeout=20)
        if isolated.parent.resolve()!=project.resolve() or not isolated.name.startswith(".proxy-test-112-"):
            raise AssertionError("Ruta de limpieza inesperada.")
        if linked:
            if os.name=="nt": os.rmdir(isolated / "node_modules")
            else: (isolated / "node_modules").unlink()
        def cleanup_error(function,path,error):
            if not isinstance(error,FileNotFoundError): raise error
        shutil.rmtree(isolated,onexc=cleanup_error)
