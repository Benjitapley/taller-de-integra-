import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const fuente = readFileSync(
  new URL("../src/services/correoAuthService.ts", import.meta.url),
  "utf8",
);
const passwordSource = readFileSync(
  new URL("../src/utils/contrasena.ts", import.meta.url),
  "utf8",
);
function compilar(source, modules) {
  const exports = {};
  runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      exports,
      URL,
      URLSearchParams,
      require: (p) => {
        assert.ok(p in modules, p);
        return modules[p];
      },
    },
  );
  return exports;
}
const user = {
  id: "identidad",
  email: "cuenta@example.com",
  email_confirmed_at: "2026-12-04",
};
const data = { user, session: { user } };
function preparar(respuestas = {}) {
  const llamadas = [];
  function auth(tipo) {
    return Object.fromEntries(
      [
        "resend",
        "verifyOtp",
        "resetPasswordForEmail",
        "getUser",
        "setSession",
        "updateUser",
        "signOut",
        "dispose",
      ].map((m) => [
        m,
        async (...args) => {
          llamadas.push({ tipo, m, args });
          const r = respuestas[m] ?? { data, error: null };
          return typeof r === "function" ? r(...args) : r;
        },
      ]),
    );
  }
  const servicio = compilar(fuente, {
    "@supabase/supabase-js": {
      isAuthError: (e) => !!e?.code,
      isAuthRetryableFetchError: () => false,
    },
    "@/lib/supabase": {
      getSupabaseClient: () => ({ auth: auth("normal") }),
      crearClienteRecuperacion: () => ({ auth: auth("recuperacion") }),
    },
    "@/utils/contrasena": compilar(passwordSource, {}),
  });
  return { ...servicio, llamadas };
}

test("registro verifica el código completo y el correo con el proveedor", async () => {
  const s = preparar();
  assert.ok(
    (await s.verificarRegistro(" Cuenta@example.com ", "12345678")).exito,
  );
  const c = s.llamadas[0];
  assert.equal(c.tipo, "normal");
  assert.deepEqual(
    { ...c.args[0] },
    { email: "cuenta@example.com", token: "12345678", type: "email" },
  );
  for (const code of ["", "123", "12345678901", "abcdefg"]) {
    assert.equal((await s.verificarRegistro(user.email, code)).exito, false);
  }
  assert.equal(s.llamadas.length, 1);
});
test("reenviar confirma solo signup y conserva el destino del enlace", async () => {
  const s = preparar();
  assert.ok(
    (await s.reenviarConfirmacion(user.email, "roomies://auth/callback")).exito,
  );
  const arg = s.llamadas[0].args[0];
  assert.equal(arg.type, "signup");
  assert.equal(arg.options.emailRedirectTo, "roomies://auth/callback");
});
test("recovery de correo existente e inexistente tiene el mismo resultado", async () => {
  for (const respuesta of [
    { data, error: null },
    { error: { code: "user_not_found" } },
  ]) {
    const s = preparar({ resetPasswordForEmail: respuesta });
    assert.ok(
      (
        await s
          .crearRecuperacion()
          .solicitar(user.email, "exp://app/--/auth/recuperar")
      ).exito,
    );
    assert.equal(s.llamadas[0].tipo, "recuperacion");
    assert.equal(
      s.llamadas[0].args[1].redirectTo,
      "exp://app/--/auth/recuperar",
    );
  }
});
test("cambiar contraseña requiere recovery verificado y coincidencia", async () => {
  const s = preparar();
  const r = s.crearRecuperacion();
  assert.equal((await r.actualizar("Seguro!123", "Seguro!123")).exito, false);
  assert.equal(s.llamadas.length, 0);
  assert.ok((await r.verificar(user.email, "12345678")).exito);
  assert.equal(s.llamadas[0].args[0].type, "recovery");
  assert.equal((await r.actualizar("Seguro!123", "Otra!123")).exito, false);
  assert.equal((await r.actualizar("abc", "abc")).exito, false);
  assert.ok((await r.actualizar("Seguro!123", "Seguro!123")).exito);
  assert.deepEqual(
    s.llamadas.map((c) => c.m),
    ["verifyOtp", "getUser", "updateUser", "signOut"],
  );
  assert.ok(s.llamadas.every((c) => c.tipo === "recuperacion"));
  assert.equal(s.llamadas[2].args[0].password, "Seguro!123");
  assert.equal((await r.actualizar("Otra!123", "Otra!123")).exito, false);
});
test("un enlace de signup o vencido no autoriza el cambio", async () => {
  const s = preparar({ getUser: { error: { code: "otp_expired" } } });
  const r = s.crearRecuperacion();
  assert.equal(
    (
      await r.abrirEnlace(
        "roomies://auth/recuperar#type=signup&access_token=x&refresh_token=y",
      )
    ).exito,
    false,
  );
  assert.equal(s.llamadas.length, 0);
  assert.equal(
    (
      await r.abrirEnlace(
        "roomies://auth/recuperar#type=recovery&access_token=x&refresh_token=y",
      )
    ).exito,
    false,
  );
  assert.ok(!s.llamadas.some((c) => c.m === "setSession"));
  assert.equal((await r.actualizar("Seguro!123", "Seguro!123")).exito, false);
});
test("expiración o cambio de identidad impiden updateUser", async () => {
  const s = preparar({
    getUser: { data: { user: { ...user, id: "otra" } }, error: null },
  });
  const r = s.crearRecuperacion();
  await r.verificar(user.email, "12345678");
  assert.equal((await r.actualizar("Seguro!123", "Seguro!123")).exito, false);
  assert.ok(!s.llamadas.some((c) => c.m === "updateUser"));
});
test("codigo vencido no filtra detalles del proveedor", async () => {
  const s = preparar({
    verifyOtp: { error: { code: "otp_expired", message: "token privado" } },
  });
  const r = await s.crearRecuperacion().verificar(user.email, "12345678");
  assert.equal(r.exito, false);
  assert.ok(!r.error.includes("token privado"));
});
test("descartar durante una verificación no deja autorizar el cambio", async () => {
  let resolver;
  const s = preparar({
    verifyOtp: () =>
      new Promise((r) => {
        resolver = r;
      }),
  });
  const r = s.crearRecuperacion();
  const pendiente = r.verificar(user.email, "12345678");
  r.descartar();
  resolver({ data, error: null });
  assert.equal((await pendiente).exito, false);
  assert.equal((await r.actualizar("Seguro!123", "Seguro!123")).exito, false);
});

test("el enlace verificado permite cambiar sin usar el cliente normal", async () => {
  const s = preparar();
  const r = s.crearRecuperacion();
  assert.ok((await r.abrirEnlace("roomies://auth/recuperar#type=recovery&access_token=x&refresh_token=y")).exito);
  assert.ok((await r.actualizar("Seguro!123", "Seguro!123")).exito);
  assert.deepEqual(s.llamadas.map(c => c.m), ["getUser", "setSession", "getUser", "updateUser", "signOut"]);
  assert.ok(s.llamadas.every(c => c.tipo === "recuperacion"));
});

test("un fallo de contraseña no anuncia éxito y permite corregirla", async () => {
  const s = preparar({ updateUser: { error: { code: "same_password" } } });
  const r = s.crearRecuperacion();
  await r.verificar(user.email, "12345678");
  const resultado = await r.actualizar("Seguro!123", "Seguro!123");
  assert.equal(resultado.exito, false);
  assert.match(resultado.error, /diferente/);
  assert.ok(!s.llamadas.some(c => c.m === "signOut"));
});

test("una revocación fallida no oculta que la contraseña ya fue guardada", async () => {
  const s = preparar({ signOut: () => Promise.reject(new Error("sin red")) });
  const r = s.crearRecuperacion();
  await r.verificar(user.email, "12345678");
  assert.ok((await r.actualizar("Seguro!123", "Seguro!123")).exito);
  assert.equal((await r.actualizar("Otra!123", "Otra!123")).exito, false);
});
