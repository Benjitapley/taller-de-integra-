/** Next/BFF/React reales; transporte HTTP ficticio explícito y sin datos compartidos. */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cp, mkdtemp, rm, rmdir, symlink, unlink } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("registro redirige al código; reenvío usa correo actual y login pendiente vuelve a verificar", {
 skip:!process.env.REPORTS_PLAYWRIGHT_PATH||!process.env.REPORTS_BROWSER_PATH,timeout:180_000,
},async()=>{
 const {chromium}=createRequire(import.meta.url)(process.env.REPORTS_PLAYWRIGHT_PATH);const project=fileURLToPath(new URL('../',import.meta.url));const isolated=await mkdtemp(join(project,'.proxy-test-auth-code-'));let next,browser,linked=false,verified=false;const errors=[],resends=[];
 const token=`fixture.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+600})).toString('base64url')}.signed`;
 const identity={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',email_confirmed_at:'2026-12-02T00:00:00Z',user_metadata:{nombre:'Cuenta Prueba',fecha_nacimiento:'2000-01-01'}};
 const session={access_token:token,refresh_token:'synthetic-refresh-code-test',token_type:'bearer'};
 const upstream=createServer(async(request,response)=>{const url=new URL(request.url,'http://fixture.invalid');response.setHeader('Content-Type','application/json');const reply=(status,body)=>{response.statusCode=status;response.end(JSON.stringify(body));};let data={};if(request.method==='POST'){const chunks=[];for await(const chunk of request)chunks.push(chunk);data=JSON.parse(Buffer.concat(chunks).toString()||'{}');}
  if(url.pathname==='/auth/v1/signup')return reply(200,{id:identity.id,email:data.email,email_confirmed_at:null});
  if(url.pathname==='/auth/v1/resend'){resends.push(data);return reply(200,{});}
  if(url.pathname==='/auth/v1/verify'){if(data.token!=='012345')return reply(400,{error_code:'otp_expired'});verified=true;return reply(200,session);}
  if(url.pathname==='/auth/v1/token'){if(data.email==='pending@example.com'||!verified)return reply(400,{error_code:'email_not_confirmed'});return reply(200,session);}
  if(url.pathname==='/auth/v1/user')return reply(200,identity);
  if(url.pathname==='/auth/v1/logout')return reply(200,{});
  if(url.pathname==='/local/v1/perfil')return reply(200,{id_usuario:1,nombre:'Cuenta Prueba'});
  if(url.pathname==='/api/publicaciones'||url.pathname==='/api/mis-publicaciones'||url.pathname==='/api/publicaciones/mias')return reply(200,{items:[],siguiente_cursor:null});
  if(url.pathname.startsWith('/conexiones/'))return reply(200,[]);
  if(url.pathname==='/api/administracion/avisos')return reply(200,{items:[],siguiente_cursor:null,no_leidos:0});
  if(url.pathname.startsWith('/api/admin/'))return reply(403,{});
  return reply(404,{});
 });
 await new Promise(resolve=>upstream.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${upstream.address().port}`;const listener=createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));const target=`http://127.0.0.1:${port}`;
 try{
  for(const name of ['next.config.ts','package.json','tsconfig.json','src','public'])await cp(join(project,name),join(isolated,name),{recursive:true});await symlink(join(project,'node_modules'),join(isolated,'node_modules'),process.platform==='win32'?'junction':'dir');linked=true;
  const clean=Object.fromEntries(Object.entries(process.env).filter(([key])=>['PATH','SYSTEMROOT','WINDIR','TEMP','TMP','COMSPEC','PATHEXT'].includes(key.toUpperCase())));
  next=spawn(process.execPath,[join(project,'node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port',String(port)],{cwd:isolated,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...clean,NEXT_TELEMETRY_DISABLED:'1',ROOMIES_LOCAL_MODE:'1',ROOMIES_RUNTIME_MODE:'disposable',WEB_AUTH_ENABLED:'true',WEB_AUTH_PROVIDER:'supabase',WEB_PROFILE_CONTRACT:'local-v1',WEB_AUTH_ORIGIN:target,WEB_AUTH_FASTAPI_ORIGIN:origin,FASTAPI_ORIGIN:origin,WEB_SUPABASE_ORIGIN:origin,WEB_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'}});next.stdout.on('data',()=>{});next.stderr.on('data',()=>{});
  for(let i=0;i<100;i++){if(next.exitCode!==null)throw new Error('Next terminó antes de estar listo');try{if((await fetch(target)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,300));}
  browser=await chromium.launch({executablePath:process.env.REPORTS_BROWSER_PATH,headless:true});const context=await browser.newContext({viewport:{width:1360,height:980}});const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(target);assert.equal(await page.getByRole('link',{name:'Verificar mi correo',exact:true}).count(),0);
  await page.getByRole('link',{name:'Crear cuenta nueva',exact:true}).click();await page.getByRole('heading',{name:'Crea tu cuenta',exact:true}).waitFor();assert.equal(await page.getByRole('link',{name:'Verificar mi correo',exact:true}).count(),0);
  await page.getByLabel('Nombre completo',{exact:true}).fill('Cuenta Prueba');await page.getByLabel('Correo electrónico',{exact:true}).fill('signup@example.com');await page.getByLabel('Fecha de nacimiento',{exact:true}).fill('2000-01-01');await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic-pass-123');await page.getByRole('button',{name:'Crear cuenta',exact:false}).click();
  await page.getByRole('heading',{name:'Verifica tu correo',exact:true}).waitFor();assert.equal(await page.getByLabel('Correo electrónico',{exact:true}).inputValue(),'signup@example.com');assert.doesNotMatch(page.url(),/@|signup%40|Synthetic/);
  await page.getByLabel('Código de verificación',{exact:true}).fill('999999');await page.getByRole('button',{name:'Verificar correo',exact:true}).click();await page.getByRole('alert').waitFor();assert.match(page.url(),/verificar/);
  await page.getByLabel('Correo electrónico',{exact:true}).fill('corrected@example.com');await page.getByRole('button',{name:'Reenviar código',exact:true}).click();await page.getByText('Revisa tu correo si la cuenta sigue pendiente.',{exact:true}).waitFor();assert.deepEqual(resends.at(-1),{email:'corrected@example.com',type:'signup'});
  await page.getByLabel('Código de verificación',{exact:true}).fill('012345');await page.getByRole('button',{name:'Verificar correo',exact:true}).click();await page.getByRole('heading',{name:'¡Bienvenido de vuelta!',exact:true}).waitFor();await page.getByText('Correo verificado correctamente. Ya puedes iniciar sesión.',{exact:true}).waitFor();
  await page.getByLabel('Correo electrónico',{exact:true}).fill('corrected@example.com');await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic-pass-123');await page.getByRole('button',{name:'Iniciar sesión',exact:false}).click();await page.getByRole('heading',{name:'¿Hay cupo?',exact:true}).waitFor();
  const pendingContext=await browser.newContext({viewport:{width:390,height:844}});const pendingPage=await pendingContext.newPage();pendingPage.on('pageerror',error=>errors.push(error.message));await pendingPage.goto(target);await pendingPage.getByLabel('Correo electrónico',{exact:true}).fill('pending@example.com');await pendingPage.getByLabel('Contraseña',{exact:true}).fill('Synthetic-pass-123');await pendingPage.getByRole('button',{name:'Iniciar sesión',exact:false}).click();await pendingPage.getByRole('heading',{name:'Verifica tu correo',exact:true}).waitFor();assert.equal(await pendingPage.getByLabel('Correo electrónico',{exact:true}).inputValue(),'pending@example.com');await pendingPage.getByRole('button',{name:'Reenviar código',exact:true}).waitFor();assert.equal(await pendingPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const fallbackContext=await browser.newContext();const fallback=await fallbackContext.newPage();await fallback.goto(target+'/verificar');await fallback.getByLabel('Correo electrónico',{exact:true}).fill('fallback@example.com');await fallback.getByRole('button',{name:'Reenviar código',exact:true}).click();await fallback.getByText('Revisa tu correo si la cuenta sigue pendiente.',{exact:true}).waitFor();assert.equal(resends.at(-1).email,'fallback@example.com');assert.deepEqual(errors,[]);
 }finally{
  await browser?.close();if(next?.exitCode===null){if(process.platform==='win32')spawnSync('taskkill',['/PID',String(next.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});else next.kill();await new Promise(resolve=>next.once('exit',resolve));}upstream.closeAllConnections();await new Promise(resolve=>upstream.close(resolve));if(!resolve(isolated).startsWith(resolve(project)+sep+'.proxy-test-auth-code-'))throw new Error('Ruta de limpieza inesperada');if(linked){if(process.platform==='win32')await rmdir(join(isolated,'node_modules'));else await unlink(join(isolated,'node_modules'));}await rm(isolated,{recursive:true,force:true,maxRetries:5,retryDelay:200});
 }
});
