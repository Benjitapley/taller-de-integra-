import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, rm, symlink, unlink } from "node:fs/promises";
import { createServer } from "node:http";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const project = fileURLToPath(new URL("../", import.meta.url));
test("rewrites HTTP con servidor aislado: sin FastAPI, usuarios ni base de datos", { timeout: process.env.PUBLICATIONS_BROWSER_TESTS === "1" ? 240_000 : 120_000 }, async (t) => {
  // No ocupar el puerto de un servidor existente ni detener procesos ajenos.
  const portCheck = createServer();
  portCheck.listen(0, "127.0.0.1");
  await once(portCheck, "listening");
  const port = portCheck.address().port;
  const base = `http://127.0.0.1:${port}`;
  await new Promise((resolve) => portCheck.close(resolve));

  // Aplicación temporal: no comparte el lock de next dev ni copia archivos .env.
  const isolated = await mkdtemp(join(project, ".proxy-test-"));
  for (const name of ["next.config.ts", "package.json", "tsconfig.json", "src", "public"]) {
    await cp(join(project, name), join(isolated, name), { recursive: true });
  }
  await symlink(join(project, "node_modules"), join(isolated, "node_modules"), process.platform === "win32" ? "junction" : "dir");

  const received = [];
  let profileMode = "ok";
  let verificationMode = "ok";
  let profileCookie = "";
  let e01Closed = false;
  const applicationsFixture = process.env.APPLICATIONS_BROWSER_TESTS === "1"
    ? (await import("./applications-browser.mjs")).createApplicationsFixture() : null;
  const upstream = createServer(async (request, response) => {
    const url = new URL(request.url, "http://fixture.invalid");
    const path = decodeURIComponent(url.pathname);
    received.push(path + url.search);
    response.setHeader("X-Proxy-Fixture", "transport-only");
    if (["/api/administracion/avisos", "/api/admin/reportes/resumen",
         "/api/admin/publicaciones/42/moderacion", "/api/publicaciones/42",
         "/api/publicaciones/42/cupos", "/conexiones/publicaciones/buscar"].includes(path)) {
      response.writeHead(200, { "Cache-Control": "no-store", "Content-Type": "application/json" });
      response.end(JSON.stringify({ path }));
      return;
    }
    if (applicationsFixture && await applicationsFixture.handle(request, response, url)) return;
    // Double of FastAPI, available only in this isolated test process.
    if (["/auth/verificar", "/auth/reenviar-codigo"].includes(path)) {
      response.setHeader("Content-Type", "application/json");
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const data = JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(data.correo, "pending@example.com");
      if (path === "/auth/verificar") assert.equal(data.codigo, "012345");
      const status = { invalid: 400, limited: 429, unavailable: 503 }[verificationMode] ?? 200;
      response.statusCode = status;
      if (status === 429) response.setHeader("Retry-After", "60");
      if (status === 200 && path === "/auth/verificar") {
        if (verificationMode === "ok") profileMode = "ok";
        if (verificationMode === "expire-after-verify") profileMode = "expired";
      }
      response.end(JSON.stringify(status === 200 ? { success: true } : { detail: "do-not-leak-upstream-details" }));
      return;
    }
    if (path === "/auth/login") {
      response.setHeader("Content-Type", "application/json");
      const jwt = `fixture.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now()/1000)+3600 })).toString("base64url")}.signature`;
      response.end(JSON.stringify({success:true,access_token:jwt,token_type:"bearer"}));
      return;
    }
    if (path === "/api/perfil") {
      response.setHeader("Content-Type", "application/json");
      const authorized = /^Bearer fixture(?:-b)?\./.test(request.headers.authorization ?? "");
      response.statusCode = authorized ? profileMode === "error" ? 500 : profileMode === "expired" ? 401 : profileMode === "empty" ? 404 : 200 : 401;
      const second = request.headers.authorization?.startsWith("Bearer fixture-b.");
      response.end(JSON.stringify({nombre:second ? "Cuenta B privada" : "Cuenta HTTP sintética", edad:profileMode === "partial" ? "" : 25, ocupacion:profileMode === "partial" ? "" : "Estudiante", ciudad:profileMode === "partial" ? "" : second ? "Ciudad B" : "Ciudad A", breve_descripcion:"Descripción del perfil", sobre_mi:"Datos exclusivos de esta cuenta", foto_perfil:profileMode === "partial" ? null : "/imagenes/fixture-avatar.png", verificado:profileMode === "pending" ? false : profileMode === "unknown" ? null : true,total_publicaciones:profileMode === "partial" ? 0 : second ? 4 : 2, access_token:"should-not-leak",contrasena:"should-not-leak"}));
      return;
    }
    if (path === "/imagenes/fixture-avatar.png") {
      response.setHeader("Content-Type", "image/png");
      response.end(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1ioAAAAASUVORK5CYII=", "base64"));
      return;
    }
    if (process.env.PUBLICATIONS_BROWSER_TESTS === "1" &&
        ["/api/publicaciones/4242", "/api/publicaciones/4242/cerrar", "/api/publicaciones/mias"].includes(path)) {
      assert.match(request.headers.authorization ?? "", /^Bearer fixture\./);
      const closing = request.method === "PATCH" && path.endsWith("/cerrar");
      if (closing) e01Closed = true;
      const publication = {
        id_publicacion: 4242, titulo: "Aviso guardado con formato canónico", ubicacion: "Sector Centro",
        estado: e01Closed ? "Cerrada" : "Disponible", tipo: "Arrendador", tipo_vivienda: "habitacion", mascota: "no",
        precio: 10000000, cupos_totales: 2, cupos_disponibles: e01Closed ? 0 : 2,
        descripcion: "Descripción guardada", imagenes: [],
        region: { id: 9, nombre: "La Araucanía" }, comuna: { id: 9112, nombre: "Padre Las Casas" },
        autor: { id_usuario: 5, nombre: "Arrendadora de prueba", foto: null },
        reglas_arrendador: ["Sin humo", "Respetar horarios"], fecha_publicacion: "2026-11-24T18:00:00Z",
      };
      const requestedState = url.searchParams.get("estado");
      const payload = path.endsWith("/mias")
        ? { items: !requestedState || requestedState === publication.estado ? [publication] : [], siguiente_cursor: null }
        : publication;
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify(payload));
      return;
    }
    // Solo respuestas sintéticas de transporte.
    response.setHeader("Content-Type", "application/json");
    if (path === "/auth/__proxy_probe") {
      response.statusCode = 401;
      response.setHeader("Set-Cookie", [
        "proxy_transport_probe=synthetic; HttpOnly; Path=/; SameSite=lax",
        "proxy_transport_clear=; Max-Age=0; Path=/; SameSite=lax",
      ]);
      response.end(JSON.stringify({ detail: "Transport fixture: no authentication" }));
      return;
    }
    if (path === "/api/__validation_probe") response.statusCode = 422;
    response.end(JSON.stringify({ path, search: url.search, cookie: request.headers.cookie ?? null }));
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  const upstreamOrigin = `http://127.0.0.1:${upstream.address().port}`;
  let output = "";
  const next = spawn(process.execPath, [join(project, "node_modules/next/dist/bin/next"), "dev", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: isolated,
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => ["PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "COMSPEC", "PATHEXT"].includes(key.toUpperCase()))), FASTAPI_ORIGIN: upstreamOrigin, WEB_AUTH_ENABLED: "true", WEB_AUTH_ORIGIN: base, WEB_AUTH_FASTAPI_ORIGIN: upstreamOrigin, NEXT_TELEMETRY_DISABLED: "1" },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  next.stdout.on("data", (chunk) => { output += chunk.toString(); });
  next.stderr.on("data", (chunk) => { output += chunk.toString(); });
  t.after(async () => {
    if (next.exitCode === null) {
      if (process.platform === "win32") {
        const stopped = spawnSync("taskkill", ["/pid", String(next.pid), "/t", "/f"], { windowsHide: true, encoding: "utf8" });
        if (stopped.status !== 0) {
          next.stdout.destroy();
          next.stderr.destroy();
          next.unref();
          upstream.closeAllConnections();
          upstream.close();
          throw new Error(`No se pudo cerrar el servidor temporal PID ${next.pid}: ${stopped.stderr || stopped.error || stopped.stdout}`);
        }
      } else next.kill("SIGTERM");
    }
    if (next.exitCode === null) await once(next, "exit");
    upstream.closeAllConnections();
    await new Promise((resolve) => upstream.close(resolve));
    // Desvincular dependencias antes de borrar; nunca recorrer node_modules real.
    if (!resolve(isolated).startsWith(resolve(project) + sep + ".proxy-test-")) throw new Error("Directorio de limpieza fuera del proyecto");
    await unlink(join(isolated, "node_modules"));
    await rm(isolated, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (next.exitCode !== null) throw new Error(`Next.js no pudo arrancar:\n${output}`);
    try {
      const response = await fetch(`${base}/api/__ready_probe`, { signal: AbortSignal.timeout(1000) });
      if (response.status === 200 && response.headers.get("x-proxy-fixture")) { ready = true; break; }
    } catch { /* Esperar el arranque del servidor, sin acceder a servicios reales. */ }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(ready, `Next.js no estuvo disponible:\n${output}`);

  await t.test("las rutas Next.js y los iconos locales no pasan al upstream", async () => {
    for (const path of ["/", "/registro", "/verificar", "/Iconos/casa.webp"]) {
      const response = await fetch(`${base}${path}`);
      assert.equal(response.status, 200, path);
      assert.equal(response.headers.get("x-proxy-fixture"), null, path);
      if (path !== "/Iconos/casa.webp") assert.match(await response.text(), /¿Hay cupo\?/);
    }
  });

  await t.test("auth web rechaza CSRF sin contactar upstream", async () => {
    const count = received.length;
    const response = await fetch(`${base}/web-api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://foreign.example.test", "X-Haycupo-CSRF": "1" }, body: JSON.stringify({ correo: "fixture@example.com", contrasena: "fixture-only" }) });
    assert.equal(response.status, 403);
    assert.equal(response.headers.getSetCookie().length, 0);
    assert.equal(received.length, count);
  });

  await t.test("handlers reales: cookie, sesión y navegación privada", async () => {
    assert.equal((await fetch(`${base}/inicio`, { redirect: "manual" })).status, 307);
    const login = await fetch(`${base}/web-api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base, "X-Haycupo-CSRF": "1" }, body: JSON.stringify({correo:"fixture@example.com",contrasena:"fixture-only"}) });
    assert.equal(login.status,200);
    assert.deepEqual(await login.json(),{success:true});
    const cookie = login.headers.getSetCookie()[0].split(";")[0];
    profileCookie = cookie;
    assert.match(cookie,/^haycupo_dev_session=/);
    assert.match(login.headers.getSetCookie()[0],/HttpOnly; SameSite=Strict/);
    const session = await fetch(`${base}/web-api/auth/sesion`, {headers:{cookie}});
    assert.deepEqual(await session.json(),{authenticated:true,user:{nombre:"Cuenta HTTP sintética"}});
    const home = await fetch(`${base}/inicio`, {headers:{cookie},redirect:"manual"});
    assert.equal(home.status,200);
    assert.match(await home.text(),/aria-label="Navegación principal"/);
  });

  await t.test("perfil React y handler privado reemplazan HTML sin exponer JWT", async () => {
    const anonymous = await fetch(`${base}/perfil`, {redirect:"manual"});
    assert.equal(anonymous.status,307);
    assert.equal((await fetch(`${base}/web-api/perfil`)).status,401);
    const html = await fetch(`${base}/perfil`,{headers:{cookie:profileCookie},redirect:"manual"});
    assert.equal(html.status,200);
    const source = await html.text();
    assert.match(source,/Mi perfil/);
    assert.match(source,/Cargando tu perfil/);
    assert.doesNotMatch(source,/should-not-leak/);
    const response=await fetch(`${base}/web-api/perfil?id_usuario=999`,{headers:{cookie:profileCookie}});
    assert.equal(response.status,200);
    const body=await response.json();
    assert.equal(body.nombre,"Cuenta HTTP sintética");
    assert.equal(body.total_publicaciones,2);
    assert.equal(response.headers.get("cache-control"),"no-store");
    assert.equal(body.access_token,undefined);
    assert.equal(body.contrasena,undefined);
    for(const method of ["POST","DELETE"]) assert.equal((await fetch(`${base}/web-api/perfil`,{method,headers:{cookie:profileCookie}})).status,405);
    assert.equal(received.includes("/api/perfil?id_usuario=999"),false);
  });
  if (process.env.PROFILE_BROWSER_TESTS === "1") {
    await t.test("perfil en navegador: carga, identidad, errores, teclado y resoluciones", async () => {
      const { profileBrowser } = await import("./profile-browser.mjs");
      await profileBrowser({base,cookie:profileCookie,setProfileMode:(mode)=>{profileMode=mode;},setVerificationMode:(mode)=>{verificationMode=mode;},playwrightPath:process.env.PROFILE_PLAYWRIGHT_PATH,browserPath:process.env.PROFILE_BROWSER_PATH});
    });
  }
  if (process.env.PUBLICATIONS_BROWSER_TESTS === "1") {
    await t.test("E01 en navegador: catálogo, ubicación, fotos y errores de guardado", async () => {
      const { publicationsBrowser } = await import("./publications-browser.mjs");
      await publicationsBrowser({ base, cookie: profileCookie, playwrightPath: process.env.PROFILE_PLAYWRIGHT_PATH, browserPath: process.env.PROFILE_BROWSER_PATH });
    });
  }
  if (applicationsFixture) {
    await t.test("aceptación en navegador: respuesta perdida, recuperación y permisos", async () => {
      const { applicationsBrowser } = await import("./applications-browser.mjs");
      await applicationsBrowser({ base, cookie: profileCookie, fixture: applicationsFixture, playwrightPath: process.env.PROFILE_PLAYWRIGHT_PATH, browserPath: process.env.PROFILE_BROWSER_PATH });
    });
  }

  await t.test("las rutas retiradas devuelven 404 sin contactar al upstream", async () => {
    const count = received.length;
    for (const path of ["/acceso", "/legacy/acceso", "/legacy/inicio", "/legacy/perfil",
      "/legacy/editar-publicacion?id=123", "/navegacion", "/static_principal/HayCupo.js",
      "/static_creacion/publicacion.js", "/PerfilU/perfil.js", "/Iconos/sidebar.css"]) {
      assert.equal((await fetch(base + path)).status, 404, path);
    }
    assert.equal(received.length, count);
  });

  await t.test("publicaciones nativas exigen sesión y conservan AppShell", async () => {
    for (const path of ["/crear", "/mis-publicaciones", "/editar-publicacion?id=123", "/publicaciones/123"]) {
      assert.equal((await fetch(`${base}${path}`, { redirect: "manual" })).status, 307, path);
    }
    for (const path of ["/mis-publicaciones", "/editar-publicacion?id=123"]) {
      const response = await fetch(`${base}${path}`, { headers: { cookie: profileCookie }, redirect: "manual" });
      assert.equal(response.status, 200, path);
      assert.match(await response.text(), /aria-label="Navegación principal"/);
    }
  });

  await t.test("conserva parámetros, cookie sintética, rutas e imágenes", async () => {
    for (const path of ["/api/__proxy_probe?texto=Temuco&limite=5", "/imagenes/__proxy_probe.png", "/conexiones/usuarios/buscar?zona=Centro"]) {
      const response = await fetch(`${base}${path}`, { headers: { Cookie: "proxy_transport_probe=synthetic" }, redirect: "manual" });
      assert.equal(response.status, 200, path);
      const body = await response.json();
      const expected = new URL(path, base);
      assert.equal(body.path, expected.pathname);
      assert.equal(body.search, expected.search);
      assert.equal(body.cookie, "proxy_transport_probe=synthetic");
    }
    for (const path of ["/conexiones", "/conexiones/"]) {
      const response = await fetch(`${base}${path}`, { redirect: "manual" });
      assert.equal(response.status, 200, path);
      assert.equal((await response.json()).path, "/conexiones/");
    }
  });

  await t.test("los rewrites conservan no-store de las rutas de administración y moderación", async () => {
    for (const path of ["/api/administracion/avisos", "/api/admin/reportes/resumen",
                        "/api/admin/publicaciones/42/moderacion", "/api/publicaciones/42",
                        "/api/publicaciones/42/cupos", "/conexiones/publicaciones/buscar"]) {
      const response = await fetch(base + path);
      assert.equal(response.status, 200, path);
      assert.equal(response.headers.get("cache-control"), "no-store", path);
      assert.equal((await response.json()).path, path);
    }
  });

  await t.test("retira auth antiguo y conserva errores de la API", async () => {
    const response = await fetch(`${base}/auth/__proxy_probe`);
    assert.equal(response.status, 410);
    assert.equal(response.headers.getSetCookie().length, 0);
    assert.equal(received.includes("/auth/__proxy_probe"), false);
    assert.equal((await fetch(`${base}/api/__validation_probe`)).status, 422);
  });

  await t.test("una ruta inexistente no se envía al backend", async () => {
    for (const path of ["/__not_implemented", "/legacy/__not_implemented"]) {
      const response = await fetch(`${base}${path}`);
      assert.equal(response.status, 404);
      assert.equal(received.includes(path), false);
    }
  });

  await t.test("el acceso no hereda Sidebar ni presenta autenticación operativa", async () => {
    const response = await fetch(base);
    const body = await response.text();
    assert.match(body, /¡Bienvenido de vuelta!/);
    assert.doesNotMatch(body, /Integración segura preparada|entorno de pruebas esté habilitado/);
    assert.match(body, /type="password"/);
    assert.doesNotMatch(body, /<aside\b|aria-label="Navegación principal"/);
    assert.match(body, /href="\/registro"/);
    assert.match(body, /<fieldset[^>]*disabled/);
    const register = await (await fetch(`${base}/registro`)).text();
    assert.match(register, /Crea tu cuenta/);
    assert.match(register, /name="fecha_nacimiento"/);
    assert.match(register, /<fieldset[^>]*disabled/);
    assert.doesNotMatch(register, /<aside\b|aria-label="Navegación principal"/);
    const home = await (await fetch(`${base}/inicio`)).text();
    assert.match(home, /¡Bienvenido de vuelta!/);
    assert.doesNotMatch(home, /aria-label="Navegación principal"/);
  });

  await t.test("navegación de verificación local, sin correos ni sesión", async () => {
    for (const path of ["/", "/registro"]) {
      const html = await (await fetch(`${base}${path}`)).text();
      assert.doesNotMatch(html, /href="\/verificar"/);
    }
    const response = await fetch(`${base}/verificar`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.getSetCookie().length, 0);
    const html = await response.text();
    assert.match(html, /Verifica tu correo/);
    assert.match(html, /autoComplete="one-time-code"/i);
    assert.match(html, /inputMode="numeric"/i);
    assert.match(html, /<fieldset[^>]*disabled/);
    assert.doesNotMatch(html, /Integración segura preparada|entorno de pruebas esté habilitado/);
    assert.match(html, /href="\/"/);
    assert.match(html, /href="\/registro"/);
    assert.doesNotMatch(html, /<aside\b|aria-label="Navegación principal"/);
    assert.equal(received.includes("/verificar"), false);
  });
});
