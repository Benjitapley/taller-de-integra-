/** Next/BFF/React reales; transporte HTTP ficticio explícito y sin datos compartidos. */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, rmdir, symlink, unlink } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("perfil: guardado único, recuperación parcial, ubicación visible y filtros", {
 skip: !process.env.REPORTS_PLAYWRIGHT_PATH || !process.env.REPORTS_BROWSER_PATH, timeout:180_000,
},async()=>{
 const {chromium}=createRequire(import.meta.url)(process.env.REPORTS_PLAYWRIGHT_PATH);
 const project=fileURLToPath(new URL('../',import.meta.url));
 const isolated=await mkdtemp(join(project,'.proxy-test-profile-design-'));
 let next,browser,linked=false,failPhoto=true;const errors=[],patches=[],searches=[];
 const profile={id_usuario:1,nombre:'Camila Demo',edad:25,ocupacion:'Estudiante',genero:'Mujer',ciudad:'Temuco',breve_descripcion:'Busco compartir un hogar',sobre_mi:'Me gusta una convivencia tranquila.',id_region_interes:9,id_comuna_interes:9101,foto_perfil:null,correo_verificado:true};
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII=','base64');
 const upstream=createServer(async(request,response)=>{
  const url=new URL(request.url,'http://fixture.invalid');response.setHeader('Content-Type','application/json');
  const reply=(status,data)=>{response.statusCode=status;response.end(JSON.stringify(data));};
  if(url.pathname==='/api/usuarios/me'){
   if(request.method==='PATCH'){const chunks=[];for await(const chunk of request)chunks.push(chunk);const data=JSON.parse(Buffer.concat(chunks));patches.push(data);Object.assign(profile,data);}
   return reply(200,profile);
  }
  if(url.pathname==='/api/usuarios/me/foto'){
   for await(const chunk of request)void chunk;
   if(failPhoto){failPhoto=false;return reply(503,{});}
   profile.foto_perfil=origin+'/storage/v1/object/public/perfiles/test/new.png';return reply(200,{foto_perfil:profile.foto_perfil});
  }
  if(url.pathname.startsWith('/storage/')){response.setHeader('Content-Type','image/png');return response.end(png);}
  if(url.pathname==='/api/regiones')return reply(200,[{id_region:9,nombre:'La Araucanía'}]);
  if(url.pathname==='/api/regiones/9/comunas')return reply(200,[{id_region:9,id_comuna:9101,nombre:'Temuco'},{id_region:9,id_comuna:9102,nombre:'Lumaco'}]);
  if(url.pathname==='/conexiones/usuarios/otros'){
   searches.push(Object.fromEntries(url.searchParams));
   return reply(200,url.searchParams.get('consulta')==='Camila'?[{id_usuario_PK:2,nombre:'Camila',edad:25,ocupacion:'Estudiante'}]:[{id_usuario_PK:2,nombre:'Camila',edad:25},{id_usuario_PK:3,nombre:'Tomás',edad:27}]);
  }
  if(url.pathname.startsWith('/conexiones/'))return reply(200,[]);
  return reply(403,{});
 });
 await new Promise(resolve=>upstream.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${upstream.address().port}`;
 const listen=createServer();await new Promise(resolve=>listen.listen(0,'127.0.0.1',resolve));const port=listen.address().port;await new Promise(resolve=>listen.close(resolve));const base=`http://127.0.0.1:${port}`;
 try{
  for(const name of ['next.config.ts','package.json','tsconfig.json','src','public'])await cp(join(project,name),join(isolated,name),{recursive:true});
  await symlink(join(project,'node_modules'),join(isolated,'node_modules'),process.platform==='win32'?'junction':'dir');linked=true;
  const clean=Object.fromEntries(Object.entries(process.env).filter(([key])=>['PATH','SYSTEMROOT','WINDIR','TEMP','TMP','COMSPEC','PATHEXT'].includes(key.toUpperCase())));
  next=spawn(process.execPath,[join(project,'node_modules/next/dist/bin/next'),'dev','--webpack','--hostname','127.0.0.1','--port',String(port)],{cwd:isolated,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...clean,NEXT_TELEMETRY_DISABLED:'1',ROOMIES_LOCAL_MODE:'1',ROOMIES_RUNTIME_MODE:'disposable',WEB_AUTH_ENABLED:'true',WEB_AUTH_PROVIDER:'supabase',WEB_PROFILE_CONTRACT:'v1',WEB_REPORTES_ENABLED:'true',WEB_AUTH_ORIGIN:base,WEB_AUTH_FASTAPI_ORIGIN:origin,FASTAPI_ORIGIN:origin,WEB_SUPABASE_ORIGIN:origin,WEB_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'}});
  next.stdout.on('data',()=>{});next.stderr.on('data',()=>{});
  for(let i=0;i<100;i++){if(next.exitCode!==null)throw new Error('Next terminó antes de estar listo');try{if((await fetch(base)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,300));}
  browser=await chromium.launch({executablePath:process.env.REPORTS_BROWSER_PATH,headless:true});
  const context=await browser.newContext({viewport:{width:1360,height:980},serviceWorkers:'block'});
  const token=`owner.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.signed`;
  await context.addCookies([{name:'roomies_sb_dev_access',value:token,url:base,httpOnly:true,sameSite:'Strict'}]);
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/perfil');await page.getByText('La Araucanía',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Editar perfil',exact:true}).click();
  const output=join(project,'.local-review');await mkdir(output,{recursive:true});
  const dialog=page.getByRole('dialog');await dialog.getByLabel('Comuna de interés',{exact:true}).selectOption('9102');
  await dialog.getByLabel('Ocupación',{exact:true}).selectOption('Ambos');
  await dialog.getByLabel('Ciudad',{exact:true}).fill('Padre Las Casas');
  const age=dialog.getByLabel('Edad',{exact:true});assert.equal(await age.getAttribute('readonly')!==null,true);
  await dialog.getByLabel('Fotografía',{exact:true}).setInputFiles({name:'avatar.png',mimeType:'image/png',buffer:png});
  assert.equal(await dialog.getByRole('button',{name:'Guardar foto',exact:true}).count(),0);
  await dialog.getByRole('button',{name:'Guardar cambios',exact:true}).click();
  await dialog.getByRole('alert').filter({hasText:/Tus datos se guardaron/}).waitFor();assert.equal(patches.length,1);
  await dialog.getByRole('button',{name:'Guardar cambios',exact:true}).click();await dialog.waitFor({state:'hidden'});
  assert.equal(patches.length,1);assert.equal(patches[0].id_comuna_interes,9102);assert.equal(patches[0].ocupacion,'Ambos');assert.equal('edad' in patches[0],false);
  await page.getByRole('button',{name:'Editar perfil',exact:true}).click();
  await dialog.getByLabel('Fotografía',{exact:true}).setInputFiles({name:'photo-only.png',mimeType:'image/png',buffer:png});
  await dialog.screenshot({path:join(output,'editar-perfil.png')});
  await dialog.getByRole('button',{name:'Guardar cambios',exact:true}).click();await dialog.waitFor({state:'hidden'});assert.equal(patches.length,1);
  await page.getByText('Lumaco',{exact:true}).waitFor();await page.getByText('Padre Las Casas',{exact:true}).waitFor();await page.getByText('Ambos',{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('img[alt="Fotografía de Camila Demo"]')?.naturalWidth>0);
  await page.screenshot({path:join(output,'perfil-actualizado.png'),fullPage:true});
  await page.setViewportSize({width:390,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:join(output,'perfil-movil.png'),fullPage:true});
  await page.goto(base+'/inicio?vista=personas');await page.getByRole('link',{name:'Tomás',exact:true}).waitFor();
  await page.getByRole('textbox',{name:'Buscar personas por nombre o palabra clave'}).fill('Camila');
  await page.getByRole('combobox',{name:/^Comuna de interés/}).selectOption('9102');await page.getByLabel('Edad mínima',{exact:true}).fill('20');await page.getByLabel('Edad máxima',{exact:true}).fill('30');await page.getByRole('combobox',{name:/^Ocupación/}).selectOption('Estudiante');
  await page.getByRole('button',{name:'Buscar',exact:true}).click();await page.getByRole('link',{name:'Tomás',exact:true}).waitFor({state:'hidden'});
  await page.getByRole('link',{name:'Camila',exact:true}).waitFor();
  assert.deepEqual(searches.at(-1),{consulta:'Camila',edad_min:'20',edad_max:'30',id_comuna:'9102',ocupacion:'Estudiante',comuna:'Lumaco'});
  assert.deepEqual(errors,[]);
 }finally{
  await browser?.close();if(next?.exitCode===null){if(process.platform==='win32')spawnSync('taskkill',['/PID',String(next.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});else next.kill();await new Promise(resolve=>next.once('exit',resolve));}
  upstream.closeAllConnections();await new Promise(resolve=>upstream.close(resolve));
  if(!resolve(isolated).startsWith(resolve(project)+sep+'.proxy-test-profile-design-'))throw new Error('Ruta de limpieza inesperada');
  if(linked){if(process.platform==='win32')await rmdir(join(isolated,'node_modules'));else await unlink(join(isolated,'node_modules'));}await rm(isolated,{recursive:true,force:true,maxRetries:5,retryDelay:200});
 }
});
