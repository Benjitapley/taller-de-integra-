import {
  isAuthError,
  isAuthRetryableFetchError,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { crearClienteRecuperacion, getSupabaseClient } from "@/lib/supabase";
import { validarContrasena } from "@/utils/contrasena";

export type ResultadoCorreo = { exito: true } | { exito: false; error: string };
export const normalizarCorreo = (s: string) => s.trim().toLowerCase();
export function validarCorreo(s: string) {
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}
function validarCodigo(c: string) {
  return /^\d{6,10}$/.test(c.trim());
}
function fallo(error: unknown): ResultadoCorreo {
  let mensaje = "No pudimos completar la operación. Inténtalo nuevamente.";
  if (isAuthError(error)) {
    switch (error.code) {
      case "otp_expired":
      case "access_denied":
      case "user_not_found":
      case "invalid_credentials":
        mensaje =
          "El código o enlace no es válido, venció o ya fue utilizado. Solicita uno nuevo.";
        break;
      case "over_email_send_rate_limit":
      case "over_request_rate_limit":
        mensaje =
          "Espera un momento antes de solicitar otro correo o volver a intentarlo.";
        break;
      case "same_password":
        mensaje = "Elige una contraseña diferente a la anterior.";
        break;
      case "weak_password":
        mensaje =
          "El servicio rechazó la contraseña. Usa una más larga y difícil de adivinar.";
        break;
      case "session_not_found":
      case "refresh_token_not_found":
      case "refresh_token_already_used":
        mensaje = "La recuperación venció. Solicita un nuevo correo.";
        break;
    }
  }
  if (isAuthRetryableFetchError(error) || error instanceof TypeError)
    mensaje =
      "No pudimos conectar con el servicio. Revisa tu conexión y vuelve a intentarlo.";
  return { exito: false, error: mensaje };
}

export async function reenviarConfirmacion(
  email: string,
  emailRedirectTo: string,
): Promise<ResultadoCorreo> {
  email = normalizarCorreo(email);
  if (!validarCorreo(email))
    return { exito: false, error: "Ingresa un correo válido." };
  try {
    const { error } = await getSupabaseClient().auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo },
    });
    if (error) return fallo(error);
    return { exito: true };
  } catch (error) {
    return fallo(error);
  }
}
export async function verificarRegistro(
  email: string,
  token: string,
): Promise<ResultadoCorreo> {
  email = normalizarCorreo(email);
  if (!validarCorreo(email) || !validarCodigo(token))
    return {
      exito: false,
      error: "Revisa el correo e ingresa el código completo del mensaje.",
    };
  try {
    const { data, error } = await getSupabaseClient().auth.verifyOtp({
      email,
      token: token.trim(),
      type: "email",
    });
    if (error) return fallo(error);
    if (
      !data.session ||
      !data.user?.email_confirmed_at ||
      normalizarCorreo(data.user.email ?? "") !== email
    )
      return {
        exito: false,
        error:
          "No se pudo confirmar la sesión. Intenta iniciar sesión si tu correo ya está confirmado.",
      };
    return { exito: true };
  } catch (error) {
    return fallo(error);
  }
}

/** Una instancia por pantalla. Los tokens solo viven en la memoria de este flujo. */
export function crearRecuperacion() {
  let cliente: SupabaseClient | undefined;
  let autorizado: string | null = null;
  let vigente = true;
  function auth() {
    if (!vigente) throw new Error("Recuperación finalizada");
    return (cliente ??= crearClienteRecuperacion()).auth;
  }
  async function acreditar(
    data: {
      user: { id: string; email?: string; email_confirmed_at?: string } | null;
      session: unknown;
    },
    email?: string,
  ): Promise<ResultadoCorreo> {
    if (!vigente)
      return { exito: false, error: "Esta recuperación ya terminó." };
    if (
      !data.session ||
      !data.user?.email_confirmed_at ||
      (email && normalizarCorreo(data.user.email ?? "") !== email)
    )
      return {
        exito: false,
        error: "No se pudo verificar la recuperación. Solicita otro correo.",
      };
    autorizado = data.user.id;
    return { exito: true };
  }
  return {
    async solicitar(
      email: string,
      redirectTo: string,
    ): Promise<ResultadoCorreo> {
      email = normalizarCorreo(email);
      if (!validarCorreo(email))
        return { exito: false, error: "Ingresa un correo válido." };
      autorizado = null;
      try {
        const { error } = await auth().resetPasswordForEmail(email, {
          redirectTo,
        });
        // Una dirección inexistente recibe el mismo resultado que una existente.
        if (
          error &&
          !(
            isAuthError(error) &&
            ["user_not_found", "email_not_found"].includes(error.code ?? "")
          )
        )
          return fallo(error);
        return { exito: true };
      } catch (error) {
        return fallo(error);
      }
    },
    async verificar(email: string, token: string): Promise<ResultadoCorreo> {
      email = normalizarCorreo(email);
      if (!validarCorreo(email) || !validarCodigo(token))
        return {
          exito: false,
          error: "Ingresa el código completo que recibiste por correo.",
        };
      autorizado = null;
      try {
        const { data, error } = await auth().verifyOtp({
          email,
          token: token.trim(),
          type: "recovery",
        });
        return error ? fallo(error) : acreditar(data, email);
      } catch (error) {
        return fallo(error);
      }
    },
    async abrirEnlace(enlace: string): Promise<ResultadoCorreo> {
      autorizado = null;
      try {
        const url = new URL(enlace);
        const p = new URLSearchParams(url.hash.slice(1));
        if (p.has("error") || url.searchParams.has("error"))
          return {
            exito: false,
            error: "El enlace venció o ya fue utilizado. Solicita otro correo.",
          };
        const access_token = p.get("access_token");
        const refresh_token = p.get("refresh_token");
        if (p.get("type") !== "recovery" || !access_token || !refresh_token)
          return {
            exito: false,
            error:
              "Abre el enlace completo de recuperación que recibiste por correo.",
          };
        const a = auth();
        const { data: identidad, error: rechazo } =
          await a.getUser(access_token);
        if (rechazo || !identidad.user?.email_confirmed_at)
          return {
            exito: false,
            error: "No se pudo verificar el enlace. Solicita otro correo.",
          };
        const { data, error } = await a.setSession({
          access_token,
          refresh_token,
        });
        return error ? fallo(error) : acreditar(data);
      } catch (error) {
        return fallo(error);
      }
    },
    async actualizar(
      password: string,
      confirmacion: string,
    ): Promise<ResultadoCorreo> {
      if (!autorizado)
        return {
          exito: false,
          error: "Primero verifica el código o abre el enlace del correo.",
        };
      const errorPassword = validarContrasena(password);
      if (errorPassword) return { exito: false, error: errorPassword };
      if (password !== confirmacion)
        return { exito: false, error: "Las contraseñas no coinciden." };
      try {
        const a = auth();
        const { data: identidad, error } = await a.getUser();
        if (error || identidad.user?.id !== autorizado)
          return {
            exito: false,
            error: "La recuperación venció. Solicita otro correo.",
          };
        const { data, error: rechazo } = await a.updateUser({ password });
        if (rechazo) return fallo(rechazo);
        if (data.user?.id !== autorizado)
          return {
            exito: false,
            error:
              "No se pudo confirmar el cambio. Intenta iniciar sesión o solicita otra recuperación.",
          };
        autorizado = null;
        // El cambio ya se guardó aunque falle la revocación. No anunciar que se cerraron todas las sesiones.
        await a.signOut({ scope: "global" }).catch(() => {});
        return { exito: true };
      } catch (error) {
        return fallo(error);
      }
    },
    descartar() {
      vigente = false;
      autorizado = null;
      void cliente?.auth.dispose().catch(() => {});
      cliente = undefined;
    },
  };
}
