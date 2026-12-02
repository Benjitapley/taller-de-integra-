import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
const source=async path=>(await readFile(new URL(path,import.meta.url),"utf8")).replace('import "server-only";',"");
const compile=value=>`data:text/javascript;base64,${Buffer.from(ts.transpileModule(value,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString("base64")}`;
const gateway=compile(await source("../src/lib/auth/gateway.ts"));
const {handleAdministration}=await import(compile((await source("../src/lib/administration.ts")).replace('"./auth/gateway"',JSON.stringify(gateway))));
const config={provider:"supabase",origin:"https://web.example.org",backend:"https://api.example.org",secure:true};
const headers={cookie:"__Host-roomies_sb_access=fixture.token.signed",origin:config.origin,"x-haycupo-csrf":"1","content-type":"application/json"};
const url=config.origin+'/web-api/administracion/avisos';
const message={id_mensaje:7,id_reporte:2,resultado:'Resuelto',texto:'Tu reporte fue revisado.',fecha:'2026-12-02T12:00:00Z',leido:false};
test('canal usa identidad HttpOnly, rutas fijas y no expone notas internas',async()=>{
 const response=await handleAdministration(new Request(url+'?limite=1',{headers:{...headers,authorization:'Bearer ajeno'}}),false,config,async(destination,options)=>{
  assert.equal(destination,config.backend+'/api/administracion/avisos?limite=1');assert.equal(options.headers.Authorization,'Bearer fixture.token.signed');assert.equal(options.cache,'no-store');
  return Response.json({items:[{...message,nota_interna:'SECRET',id_administrador:1}],siguiente_cursor:null,no_leidos:1});
 });assert.equal(response.status,200);assert.deepEqual(await response.json(),{items:[message],siguiente_cursor:null,no_leidos:1});
 assert.equal((await handleAdministration(new Request(url),false,config,async()=>assert.fail())).status,401);
 for(const query of ['id_usuario=5','cursor=a&cursor=b','limite=51'])assert.equal((await handleAdministration(new Request(url+'?'+query,{headers}),false,config,async()=>assert.fail())).status,422);
 assert.equal((await handleAdministration(new Request(url,{method:'POST',headers,body:'{}'}),false,config,async()=>assert.fail())).status,405);
});
test('marcar leídos requiere CSRF, lista propia acotada y confirmación exacta',async()=>{
 const request=(body={ids:[7]},extra={})=>new Request(url+'/lectura',{method:'PATCH',headers:{...headers,...extra},body:JSON.stringify(body)});
 assert.equal((await handleAdministration(request({ids:[7]},{origin:'https://otra.invalid'}),true,config,async()=>assert.fail())).status,403);
 for(const body of [{ids:[]},{ids:[7,7]},{ids:[7],id_usuario:2},{ids:Array.from({length:51},(_,i)=>i+1)}])assert.equal((await handleAdministration(request(body),true,config,async()=>assert.fail())).status,422);
 const response=await handleAdministration(request(),true,config,async(destination,options)=>{
  assert.equal(destination,config.backend+'/api/administracion/avisos/lectura');assert.deepEqual(JSON.parse(options.body),{ids:[7]});return Response.json({leidos:[7]});
 });assert.equal(response.status,200);
 assert.equal((await handleAdministration(request(),true,config,async()=>Response.json({leidos:[8]}))).status,503);
 for(const status of [401,403,404,503]){
  const denied=await handleAdministration(new Request(url,{headers}),false,config,async()=>Response.json({nota_interna:'SECRET'},{status}));
  assert.equal(denied.status,status);assert.doesNotMatch(await denied.text(),/SECRET/);assert.equal(denied.headers.has('set-cookie'),status===401);
 }
});
