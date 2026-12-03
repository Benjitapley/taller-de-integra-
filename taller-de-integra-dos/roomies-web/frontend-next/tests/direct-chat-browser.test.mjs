/** Next/BFF/React reales; transporte HTTP ficticio explícito y sin datos compartidos. */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cp, mkdtemp, rm, rmdir, symlink, unlink } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("chat recupera permisos tras fallos y Personas muestra fotos con respaldo", {
 skip: !process.env.REPORTS_PLAYWRIGHT_PATH || !process.env.REPORTS_BROWSER_PATH, timeout:180_000,
},async()=>{
 const {chromium}=createRequire(import.meta.url)(process.env.REPORTS_PLAYWRIGHT_PATH);
 const project=fileURLToPath(new URL('../',import.meta.url));
 const isolated=await mkdtemp(join(project,'.proxy-test-direct-chat-'));
 let next,browser,linked=false,status=404,holdSend=false,releaseSend;const errors=[],sent=[],requests=[];
 const message={id_mensaje:1,id_conexion:7,id_emisor:2,nombre_emisor:'Camila',contenido:'Hola Tomás',fecha:'2026-12-03T12:00:00Z'};
 const person={id_usuario_PK:2,nombre:'Camila',edad:24,foto_perfil:'/imagenes/photo.png'};
 const upstream=createServer(async(request,response)=>{
  const url=new URL(request.url,'http://fixture.invalid');requests.push(url.pathname);response.setHeader('Content-Type','application/json');
  const reply=(status,data)=>{response.statusCode=status;response.end(JSON.stringify(data));};
  if(url.pathname==='/local/v1/perfil')return reply(200,{id_usuario:1,nombre:'Tomás'});
  if(url.pathname==='/conexiones/usuarios/otros')return reply(200,[person,{...person,id_usuario_PK:3,nombre:'Sin foto',foto_perfil:null},{...person,id_usuario_PK:4,nombre:'Imagen rota',foto_perfil:'/imagenes/broken.png'}]);
  if(url.pathname==='/conexiones/usuarios/2')return reply(200,person);
  if(url.pathname==='/conexiones/aceptadas')return reply(200,[{id_conexion:7,id_solicitante_FK:1,id_receptor_FK:2,estado:'Aceptada',fecha_solicitud:'2026-12-03T12:00:00Z'}]);
  if(['/conexiones/recibidas','/conexiones/enviadas'].includes(url.pathname))return reply(200,[]);
  if(url.pathname==='/conexiones/7/mensajes'){
   if(status!==200)return reply(status,{detail:'Not Found'});
   if(request.method==='POST'){const chunks=[];for await(const chunk of request)chunks.push(chunk);const data=JSON.parse(Buffer.concat(chunks));sent.push(data);if(holdSend)await new Promise(resolve=>{releaseSend=resolve;});return reply(201,{...message,id_mensaje:2,id_emisor:1,nombre_emisor:'Tomás',contenido:data.contenido});}
   return reply(200,{items:[message],antes:null});
  }
  if(url.pathname.startsWith('/conexiones/'))return reply(404,{});
  if(url.pathname.includes('ubicaciones'))return reply(200,[]);
  return reply(403,{});
 });
 await new Promise(resolve=>upstream.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${upstream.address().port}`;
 const listen=createServer();await new Promise(resolve=>listen.listen(0,'127.0.0.1',resolve));const port=listen.address().port;await new Promise(resolve=>listen.close(resolve));const base=`http://127.0.0.1:${port}`;
 try{
  for(const name of ['next.config.ts','package.json','tsconfig.json','src','public'])await cp(join(project,name),join(isolated,name),{recursive:true});
  await symlink(join(project,'node_modules'),join(isolated,'node_modules'),process.platform==='win32'?'junction':'dir');linked=true;
  const clean=Object.fromEntries(Object.entries(process.env).filter(([key])=>['PATH','SYSTEMROOT','WINDIR','TEMP','TMP','COMSPEC','PATHEXT'].includes(key.toUpperCase())));
  next=spawn(process.execPath,[join(project,'node_modules/next/dist/bin/next'),'dev','--webpack','--hostname','127.0.0.1','--port',String(port)],{cwd:isolated,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...clean,NEXT_TELEMETRY_DISABLED:'1',ROOMIES_LOCAL_MODE:'1',ROOMIES_RUNTIME_MODE:'disposable',WEB_AUTH_ENABLED:'true',WEB_AUTH_PROVIDER:'supabase',WEB_PROFILE_CONTRACT:'local-v1',WEB_REPORTES_ENABLED:'true',WEB_AUTH_ORIGIN:base,WEB_AUTH_FASTAPI_ORIGIN:origin,FASTAPI_ORIGIN:origin,WEB_SUPABASE_ORIGIN:origin,WEB_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'}});
  next.stdout.on('data',()=>{});next.stderr.on('data',()=>{});
  for(let i=0;i<100;i++){if(next.exitCode!==null)throw new Error('Next terminó antes de estar listo');try{if((await fetch(base)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,300));}
  browser=await chromium.launch({executablePath:process.env.REPORTS_BROWSER_PATH,headless:true});
  const context=await browser.newContext({viewport:{width:1360,height:980},serviceWorkers:'block'});
  const token=`owner.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.signed`;
  await context.addCookies([{name:'roomies_sb_dev_access',value:token,url:base,httpOnly:true,sameSite:'Strict'}]);
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/mis-conexiones');await page.getByRole('button',{name:'Abrir chat',exact:true}).click({timeout:15000}).catch(async error=>{console.error(await page.locator('body').innerText(),requests);throw error;});
  await page.getByRole('alert').filter({hasText:/temporalmente/}).waitFor();
  const editor=page.getByRole('textbox',{name:'Mensaje a Camila'});
  assert.equal(await editor.isDisabled(),true);assert.doesNotMatch(await page.locator('body').innerText(),/requiere contactos aceptados/);
  status=200;await page.waitForFunction(()=>!document.querySelector('#direct-message')?.disabled);
  await page.getByText('Hola Tomás',{exact:true}).waitFor();await editor.fill('Hola Camila');await page.getByRole('button',{name:'Enviar mensaje',exact:true}).click();
  await page.getByRole('log').getByText('Hola Camila',{exact:true}).waitFor();assert.equal(sent.length,1);assert.equal(sent[0].contenido,'Hola Camila');assert.ok(sent[0].id_cliente);
  holdSend=true;
  await editor.fill('Respuesta tardía');
  await page.getByRole('button',{name:'Enviar mensaje',exact:true}).click();
  for(let attempt=0;attempt<80&&!releaseSend;attempt++)await new Promise(resolve=>setTimeout(resolve,50));
  assert.ok(releaseSend);
  status=403;await page.getByRole('alert').filter({hasText:/requiere contactos aceptados/}).waitFor();assert.equal(await editor.isDisabled(),true);
  const late=page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith('/mensajes'));
  releaseSend();
  assert.equal((await late).status(),201);
  assert.doesNotMatch(await page.getByRole('log').innerText(),/Respuesta tardía|Hola Tomás/);
  status=200;await page.waitForFunction(()=>!document.querySelector('#direct-message')?.disabled);
  await page.route('**/imagenes/*.png',route=>route.request().url().endsWith('broken.png')?route.fulfill({status:404}):route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="purple"/></svg>'}));
  await page.goto(base+'/inicio?vista=personas');const photo=page.getByRole('img',{name:'Fotografía de Camila'});await photo.waitFor();
  await page.waitForFunction(()=>document.querySelector('img[alt="Fotografía de Camila"]')?.naturalWidth>0);
  await page.getByRole('link',{name:'Sin foto',exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('img[alt="Fotografía de Imagen rota"]'));
  assert.match(await page.getByRole('link',{name:'Sin foto',exact:true}).locator('xpath=ancestor::article').innerText(),/S/);
  assert.deepEqual(errors,[]);
 }finally{
  await browser?.close();if(next?.exitCode===null){if(process.platform==='win32')spawnSync('taskkill',['/PID',String(next.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});else next.kill();await new Promise(resolve=>next.once('exit',resolve));}
  upstream.closeAllConnections();await new Promise(resolve=>upstream.close(resolve));
  if(!resolve(isolated).startsWith(resolve(project)+sep+'.proxy-test-direct-chat-'))throw new Error('Ruta de limpieza inesperada');
  if(linked){if(process.platform==='win32')await rmdir(join(isolated,'node_modules'));else await unlink(join(isolated,'node_modules'));}await rm(isolated,{recursive:true,force:true,maxRetries:5,retryDelay:200});
 }
});
