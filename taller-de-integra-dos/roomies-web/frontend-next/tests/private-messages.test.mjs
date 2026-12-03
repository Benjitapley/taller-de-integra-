import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
const compile=s=>`data:text/javascript;base64,${Buffer.from(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString("base64")}`;
const source=async path=>(await readFile(new URL(path,import.meta.url),"utf8")).replace('import "server-only";',"");
const gateway=compile(await source('../src/lib/auth/gateway.ts'));
const validation=compile(await source('../src/features/perfil/validation.ts'));
const profile=compile((await source('../src/lib/perfil/server.ts')).replace('"../auth/gateway"',JSON.stringify(gateway)).replace('"../../features/perfil/validation"',JSON.stringify(validation)));
const {contactResource}=await import(compile((await source('../src/lib/conexiones/resources.ts')).replace('"../perfil/server"',JSON.stringify(profile)).replace('"../auth/gateway"',JSON.stringify(gateway))));
const {changeResponsible}=await import(compile((await source('../src/lib/recorrido/responsible.ts')).replace('"../auth/gateway"',JSON.stringify(gateway))));
const config={provider:"supabase",origin:"https://web.example.org",backend:"https://api.example.org",secure:true};
const headers={cookie:"__Host-roomies_sb_access=fixture.token.signed",origin:config.origin,"X-Haycupo-CSRF":"1","Content-Type":"application/json"};
const request=(method="GET",body,extra={})=>new Request(config.origin+"/web-api/conexiones/7/mensajes",{method,headers:{...headers,...extra},...(body?{body:JSON.stringify(body)}:{})});
const message={id_mensaje:1,id_conexion:7,id_emisor:2,nombre_emisor:"Camila",contenido:"Hola",fecha:"2026-12-02T12:00:00Z"};
test("chat no envía identidad del cliente y exige CSRF",async()=>{
 const deny=async()=>{throw Error('No upstream');};
 const body={contenido:"Hola",id_cliente:"11111111-1111-4111-8111-111111111111"};
 assert.equal((await contactResource(request("POST",{...body,id_emisor:99}),"7","mensajes",config,deny)).status,422);
 assert.equal((await contactResource(request("POST",body,{origin:"https://other.example.org"}),"7","mensajes",config,deny)).status,403);
 assert.equal((await contactResource(request("GET",undefined,{cookie:""}),"7","mensajes",config,deny)).status,401);
 const response=await contactResource(request("POST",body),"7","mensajes",config,async(url,options)=>{assert.equal(url,config.backend+"/conexiones/7/mensajes");assert.equal(options.headers.Authorization,"Bearer fixture.token.signed");return Response.json(message,{status:201});});
 assert.equal(response.status,201);
});
test("chat respeta denegaciones, elimina datos privados y rechaza conversación ajena",async()=>{
 const denied=await contactResource(request(),"7","mensajes",config,async()=>Response.json({secret:"PRIVATE"},{status:403}));assert.equal(denied.status,403);assert.doesNotMatch(await denied.text(),/PRIVATE/);
 const response=await contactResource(request(),"7","mensajes",config,async()=>Response.json({items:[{...message,id_cliente:"private",correo:"private"}],antes:null}));assert.deepEqual(await response.json(),{items:[message],antes:null});
 assert.equal((await contactResource(request(),"7","mensajes",config,async()=>Response.json({items:[{...message,id_conexion:8}],antes:null}))).status,503);
});
test("cambio de responsable conserva la autorización del servidor",async()=>{
 const req=request("PATCH",{id_usuario:3});
 assert.equal((await changeResponsible(req,"1",config,async()=>Response.json({}, {status:403}))).status,403);
 const saved=await changeResponsible(request("PATCH",{id_usuario:3}),"1",config,async()=>Response.json({id_arriendo:1,id_responsable:3,secret:"private"}));assert.deepEqual(await saved.json(),{id_arriendo:1,id_responsable:3});
});

test("una ruta de chat ausente es indisponibilidad, no rechazo de contacto",async()=>{
 const response=await contactResource(request(),"7","mensajes",config,async()=>Response.json({detail:"Not Found"},{status:404}));
 assert.equal(response.status,503);assert.match((await response.json()).detail,/temporalmente/);
 const expired=await contactResource(request(),"7","mensajes",config,async()=>Response.json({}, {status:401}));
 assert.equal(expired.status,401);assert.equal(expired.headers.has("set-cookie"),true);
});

test("perfil público conserva comuna y presentación, foto segura y excluye identidad privada",async()=>{
 const response=await contactResource(new Request(config.origin+'/web-api/personas/7',{headers}),"7","perfil",config,async()=>Response.json({id_usuario_PK:7,nombre:'Camila',id_region_interes:9,id_comuna_interes:9101,breve_descripcion:'Hola',sobre_mi:'Mi biografía',genero:'Mujer',foto_perfil:'https://evil.example.org/tracker.png',correo:'private',supabase_user_id:'private',ciudad:'Antigua'}));
 assert.equal(response.status,200);const person=await response.json();assert.equal(person.id_comuna_interes,9101);assert.equal(person.breve_descripcion,'Hola');assert.equal(person.foto_perfil,null);assert.doesNotMatch(JSON.stringify(person),/private|Antigua/);
});
