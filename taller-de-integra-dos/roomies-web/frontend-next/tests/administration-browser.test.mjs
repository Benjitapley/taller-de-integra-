/** Next/BFF/React reales; transporte HTTP ficticio explícito y sin datos compartidos. */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cp, mkdtemp, rm, rmdir, symlink, unlink } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("canal de Administración: mensajes propios, no leídos, reintento, paginación y sin respuestas", {
 skip: !process.env.REPORTS_PLAYWRIGHT_PATH || !process.env.REPORTS_BROWSER_PATH, timeout:180_000,
},async()=>{
 const {chromium}=createRequire(import.meta.url)(process.env.REPORTS_PLAYWRIGHT_PATH);
 const project=fileURLToPath(new URL('../',import.meta.url));
 const isolated=await mkdtemp(join(project,'.proxy-test-administration-'));
 let next,browser,linked=false,failRead=true;const errors=[];
 const messages=Array.from({length:35},(_,index)=>({id_mensaje:35-index,id_reporte:35-index,resultado:index%2?'Descartado':'Resuelto',texto:`Resultado del reporte ficticio ${35-index}.`,fecha:'2026-12-02T12:00:00Z',leido:false,nota_interna:'PRIVATE_SENTINEL'}));
 const upstream=createServer(async(request,response)=>{
  const url=new URL(request.url,'http://fixture.invalid');response.setHeader('Content-Type','application/json');
  const reply=(status,data)=>{response.statusCode=status;response.end(JSON.stringify(data));};
  const own=request.headers.authorization?.startsWith('Bearer owner.');
  if(url.pathname==='/local/v1/perfil')return reply(200,{nombre:own?'Reportante ficticio':'Otra persona'});
  if(['/api/publicaciones/mias','/api/mis-publicaciones'].includes(url.pathname))return reply(200,{items:[],siguiente_cursor:null});
  if(url.pathname.startsWith('/api/admin/'))return reply(403,{});
  if(url.pathname==='/api/administracion/avisos'){
   const offset=Number(url.searchParams.get('cursor')??0),limit=Number(url.searchParams.get('limite')??30);const rows=own?messages:[];
   return reply(200,{items:rows.slice(offset,offset+limit),siguiente_cursor:offset+limit<rows.length?String(offset+limit):null,no_leidos:rows.filter(row=>!row.leido).length});
  }
  if(url.pathname==='/api/administracion/avisos/lectura'){
   const chunks=[];for await(const chunk of request)chunks.push(chunk);const data=JSON.parse(Buffer.concat(chunks));
   if(!own)return reply(404,{});
   for(const row of messages)if(data.ids.includes(row.id_mensaje))row.leido=true;
   if(failRead){failRead=false;return reply(503,{});}
   return reply(200,{leidos:data.ids});
  }
  return reply(404,{});
 });
 await new Promise(resolve=>upstream.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${upstream.address().port}`;
 const listen=createServer();await new Promise(resolve=>listen.listen(0,'127.0.0.1',resolve));const port=listen.address().port;await new Promise(resolve=>listen.close(resolve));const base=`http://127.0.0.1:${port}`;
 try{
  for(const name of ['next.config.ts','package.json','tsconfig.json','src','public'])await cp(join(project,name),join(isolated,name),{recursive:true});
  await symlink(join(project,'node_modules'),join(isolated,'node_modules'),process.platform==='win32'?'junction':'dir');linked=true;
  const clean=Object.fromEntries(Object.entries(process.env).filter(([key])=>['PATH','SYSTEMROOT','WINDIR','TEMP','TMP','COMSPEC','PATHEXT'].includes(key.toUpperCase())));
  next=spawn(process.execPath,[join(project,'node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port',String(port)],{cwd:isolated,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...clean,NEXT_TELEMETRY_DISABLED:'1',ROOMIES_LOCAL_MODE:'1',ROOMIES_RUNTIME_MODE:'disposable',WEB_AUTH_ENABLED:'true',WEB_AUTH_PROVIDER:'supabase',WEB_PROFILE_CONTRACT:'local-v1',WEB_REPORTES_ENABLED:'true',WEB_AUTH_ORIGIN:base,WEB_AUTH_FASTAPI_ORIGIN:origin,FASTAPI_ORIGIN:origin,WEB_SUPABASE_ORIGIN:origin,WEB_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'}});
  next.stdout.on('data',()=>{});next.stderr.on('data',()=>{});
  for(let i=0;i<100;i++){if(next.exitCode!==null)throw new Error('Next terminó antes de estar listo');try{if((await fetch(base)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,300));}
  browser=await chromium.launch({executablePath:process.env.REPORTS_BROWSER_PATH,headless:true});
  async function session(who){const context=await browser.newContext({viewport:{width:1360,height:980},serviceWorkers:'block'});const token=`${who}.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.signed`;await context.addCookies([{name:'roomies_sb_dev_access',value:token,url:base,httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));return {context,page};}
  const own=await session('owner'),other=await session('other');const page=own.page;
  await page.goto(base+'/chat');await page.getByText('35 nuevos',{exact:true}).waitFor();await page.getByRole('link',{name:/Administración de Roomies/}).click();await page.getByRole('heading',{name:'Administración de Roomies',exact:true}).waitFor();
  await page.getByText(/no pudimos marcarlos como leídos/).waitFor();assert.equal(await page.getByRole('textbox').count(),0);assert.doesNotMatch(await page.locator('body').innerText(),/PRIVATE_SENTINEL/);
  await page.getByRole('button',{name:'Actualizar avisos',exact:true}).click();await page.getByText(/no pudimos marcarlos como leídos/).waitFor({state:'hidden'});
  assert.equal(messages.filter(row=>!row.leido).length,5);
  await page.getByRole('button',{name:'Ver avisos anteriores',exact:true}).click();await page.getByText('Resultado de tu reporte #1',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Ver avisos anteriores',exact:true}).waitFor({state:'hidden'});
  assert.equal(await page.getByText(/^Resultado de tu reporte #/).count(),35);
  await page.getByRole('button',{name:'Actualizar avisos',exact:true}).waitFor({state:'visible'});
  await page.getByRole('link',{name:'‹ Volver a Chat',exact:true}).click();await page.getByRole('link',{name:/Administración de Roomies/}).waitFor();assert.equal(await page.getByText(/nuevos/).count(),0);
  messages.unshift({id_mensaje:36,id_reporte:36,resultado:'Resuelto',texto:'Nuevo resultado recibido.',fecha:'2026-12-02T13:00:00Z',leido:false});
  await page.reload();await page.getByText('1 nuevo',{exact:true}).waitFor();await page.getByRole('link',{name:/Administración de Roomies/}).click();await page.getByText('Nuevo resultado recibido.',{exact:true}).waitFor();
  for(const width of [768,390]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
  await other.page.goto(base+'/chat');assert.equal(await other.page.getByRole('link',{name:/Administración de Roomies/}).count(),0);
  await other.page.goto(base+'/chat/administracion');await other.page.getByText(/Todavía no tienes avisos/).waitFor();assert.doesNotMatch(await other.page.locator('body').innerText(),/Resultado del reporte ficticio|Nuevo resultado recibido/);
  assert.equal((await other.context.request.patch(base+'/web-api/administracion/avisos/lectura',{headers:{Origin:base,'X-Haycupo-CSRF':'1'},data:{ids:[36]}})).status(),404);
  assert.equal((await own.context.request.post(base+'/web-api/administracion/avisos',{data:{texto:'Intento de respuesta'}})).status(),405);assert.deepEqual(errors,[]);
 }finally{
  await browser?.close();if(next?.exitCode===null){if(process.platform==='win32')spawnSync('taskkill',['/PID',String(next.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});else next.kill();await new Promise(resolve=>next.once('exit',resolve));}
  upstream.closeAllConnections();await new Promise(resolve=>upstream.close(resolve));
  if(!resolve(isolated).startsWith(resolve(project)+sep+'.proxy-test-administration-'))throw new Error('Ruta de limpieza inesperada');
  if(linked){if(process.platform==='win32')await rmdir(join(isolated,'node_modules'));else await unlink(join(isolated,'node_modules'));}await rm(isolated,{recursive:true,force:true,maxRetries:5,retryDelay:200});
 }
});
