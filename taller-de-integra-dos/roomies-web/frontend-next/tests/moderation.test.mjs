import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
const source=async path=>(await readFile(new URL(path,import.meta.url),"utf8")).replace('import "server-only";',"");
const compile=value=>`data:text/javascript;base64,${Buffer.from(ts.transpileModule(value,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString("base64")}`;
const gateway=compile(await source("../src/lib/auth/gateway.ts"));
const contracts=compile(await source("../src/features/reportes/contracts.ts"));
const reports=compile((await source("../src/lib/reportes.ts")).replace('"./auth/gateway"',JSON.stringify(gateway)).replace('"../features/reportes/contracts"',JSON.stringify(contracts)));
const {handlePublicationModeration}=await import(compile((await source("../src/lib/admin/moderation.ts")).replace('"../auth/gateway"',JSON.stringify(gateway)).replace('"../reportes"',JSON.stringify(reports))));
const config={provider:"supabase",origin:"https://web.example.org",backend:"https://api.example.org",secure:true};
const headers={cookie:"__Host-roomies_sb_access=fixture.token.signed",origin:config.origin,"x-haycupo-csrf":"1","content-type":"application/json","idempotency-key":"00000000-0000-4000-8000-000000000001"};
const body={oculta:true,oculta_esperada:false,motivo:"Motivo verificado",id_reporte:2};
const request=(data=body,extra={})=>new Request(config.origin+"/web-api/admin/publicaciones/6/moderacion",{method:"PATCH",headers:{...headers,...extra},body:JSON.stringify(data)});
test("moderación protege origen, motivo, identificadores y reintentos",async()=>{
 process.env.WEB_REPORTES_ENABLED="true";
 assert.equal((await handlePublicationModeration(request(body,{origin:"https://otra.invalid"}),"6",config,async()=>assert.fail())).status,403);
 assert.equal((await handlePublicationModeration(request({...body,motivo:" "}),"6",config,async()=>assert.fail())).status,422);
 assert.equal((await handlePublicationModeration(request({...body,id_administrador:4}),"6",config,async()=>assert.fail())).status,422);
 const response=await handlePublicationModeration(request(),"6",config,async(url,options)=>{
  assert.equal(url,config.backend+"/api/admin/publicaciones/6/moderacion");
  assert.equal(options.headers["Idempotency-Key"],headers["idempotency-key"]);
  assert.deepEqual(JSON.parse(options.body),body);
  return Response.json({id_publicacion:6,id_actuacion:1,oculta:true,secret:"no"});
 });
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{id_publicacion:6,id_actuacion:1,oculta:true});
 assert.equal((await handlePublicationModeration(request(),"6",config,async()=>Response.json({},{status:403}))).status,403);
 assert.equal((await handlePublicationModeration(request(),"6",config,async()=>Response.json({id_publicacion:7,id_actuacion:1,oculta:true}))).status,503);
});
