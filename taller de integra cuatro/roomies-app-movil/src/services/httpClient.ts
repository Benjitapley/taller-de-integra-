import { estaSupabaseConfigurado, getSupabaseClient } from "@/lib/supabase";
import type { CodigoErrorHttp, ErrorHttp, OpcionesFormularioHttp, OpcionesPeticionHttp, ResultadoHttp } from "@/types/Http";

function fallo(codigo: CodigoErrorHttp, error: string, estadoHttp?: number): ErrorHttp {
  return { exito: false, codigo, error, ...(estadoHttp === undefined ? {} : { estadoHttp }) };
}

function fallosPorEstado(estadoHttp: number): ErrorHttp {
  if (estadoHttp === 401) {
    return fallo("no_autorizado", "El servicio no aceptó tu sesión.", estadoHttp);
  }
  if (estadoHttp === 403) {
    return fallo("sin_permiso", "No tienes permiso para realizar esta acción.", estadoHttp);
  }
  const mensaje = estadoHttp === 404
    ? "No se encontró el recurso solicitado."
    : estadoHttp === 400 || estadoHttp === 422
      ? "Revisa los datos que enviaste."
      : estadoHttp === 429
        ? "Se alcanzó el límite de solicitudes. Espera un momento e inténtalo otra vez."
        : "No pudimos completar la solicitud. Inténtalo más tarde.";
  // No propagar cuerpos de error que puedan contener datos internos o sensibles.
  return fallo("http", mensaje, estadoHttp);
}

type CodigosErrorServidor = Partial<Pick<ErrorHttp, "codigoServicio" | "codigoServidor">>;

/**
 * Código corto del cuerpo de un error de TI2 (`code` de convivencia, `codigo` de reportes/contrato 1.4).
 * Solo se copian identificadores simples (nunca el mensaje del servidor).
 */
async function leerCodigosError(respuesta: Response): Promise<CodigosErrorServidor> {
  try {
    const cuerpo: unknown = await (typeof respuesta.clone === "function" ? respuesta.clone() : respuesta).json();
    if (typeof cuerpo !== "object" || cuerpo === null) return {};
    const bruto = cuerpo as Record<string, unknown>;
    const codigoServicio = [bruto.code, bruto.codigo].find(
      (valor): valor is string => typeof valor === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(valor),
    );
    const codigoServidor = typeof bruto.codigo === "string" && /^[a-z0-9_]{1,64}$/.test(bruto.codigo)
      ? bruto.codigo
      : undefined;
    return {
      ...(codigoServicio === undefined ? {} : { codigoServicio }),
      ...(codigoServidor === undefined ? {} : { codigoServidor }),
    };
  } catch {
    return {};
  }
}

function codigoPorEstado(estadoHttp: number): string | undefined {
  if (estadoHttp === 413) return "archivo_muy_grande";
  if (estadoHttp === 415) return "tipo_archivo_no_permitido";
  return undefined;
}

async function falloRespuesta(respuesta: Response): Promise<ErrorHttp> {
  const codigos = await leerCodigosError(respuesta);
  const codigoServidor = codigos.codigoServidor ?? codigoPorEstado(respuesta.status);
  return {
    ...fallosPorEstado(respuesta.status),
    ...codigos,
    ...(codigoServidor === undefined ? {} : { codigoServidor }),
  };
}

/**
 * M4-A07: peticiones JSON a TI2. El SDK administra los tokens;
 * este módulo los obtiene para cada petición, sin guardarlos ni registrarlos.
 * Los adaptadores de cada recurso deben validar la forma de `datos` (unknown).
 */
export async function solicitarJson(
  ruta: string,
  opciones: OpcionesPeticionHttp = {},
): Promise<ResultadoHttp> {
  return solicitar(ruta, opciones, "json");
}

/** Envía FormData sin serializar ni fijar Content-Type; espera una respuesta JSON. */
export async function solicitarFormulario(
  ruta: string,
  opciones: OpcionesFormularioHttp,
): Promise<ResultadoHttp> {
  return solicitar(ruta, { ...opciones, metodo: opciones.metodo ?? "POST" }, "formulario");
}

const RESERVADAS = ["authorization", "content-type", "accept", "host", "content-length"];
const NOMBRE_CABECERA_VALIDO = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

function agregarCabeceras(
  cabeceras: Record<string, string>,
  adicionales: Record<string, string> | undefined,
): boolean {
  if (adicionales === undefined) return true;
  if (typeof adicionales !== "object" || adicionales === null || Array.isArray(adicionales)) return false;

  const nombresUsados = new Set(Object.keys(cabeceras).map((nombre) => nombre.toLowerCase()));
  for (const [nombre, valor] of Object.entries(adicionales)) {
    const nombreNormalizado = nombre.toLowerCase();
    if (
      !NOMBRE_CABECERA_VALIDO.test(nombre)
      || RESERVADAS.includes(nombreNormalizado)
      || nombresUsados.has(nombreNormalizado)
      || typeof valor !== "string"
      || /[\r\n]/.test(valor)
    ) {
      return false;
    }
    nombresUsados.add(nombreNormalizado);
    Object.defineProperty(cabeceras, nombre, { value: valor, enumerable: true, configurable: true, writable: true });
  }
  return true;
}

function esFormulario(cuerpo: unknown): cuerpo is FormData {
  return typeof FormData !== "undefined" && cuerpo instanceof FormData;
}

/** Un único transporte mantiene las mismas protecciones para JSON y multipart. */
async function solicitar(
  ruta: string,
  opciones: OpcionesPeticionHttp,
  formato: "json" | "formulario",
): Promise<ResultadoHttp> {
  let base: URL;
  try {
    // Referencia estática necesaria para que Expo incluya el valor por entorno.
    const configuracion = process.env.EXPO_PUBLIC_API_URL?.trim();
    if (!configuracion) throw new Error();
    base = new URL(configuracion);
    if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
      throw new Error();
    }
    base.pathname = `${base.pathname.replace(/\/+$/, "")}/`;
  } catch {
    return fallo("configuracion", "La conexión con el servicio todavía no está configurada correctamente.");
  }

  let url: URL;
  try {
    // Solo rutas de esta API: no aceptar URLs externas para enviarles el Bearer.
    if (!ruta.startsWith("/") || ruta.startsWith("//") || ruta.includes("\\")) throw new Error();
    const rutaRelativa = base.pathname.endsWith("/api/") && ruta.startsWith("/api/")
      ? ruta.slice("/api/".length)
      : ruta.slice(1);
    url = new URL(rutaRelativa, base);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname) || url.hash) throw new Error();
  } catch {
    return fallo("peticion_invalida", "La ruta de la solicitud no es válida.");
  }

  const metodo = opciones.metodo ?? "GET";
  if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(metodo)) {
    return fallo("peticion_invalida", "El método de la solicitud no es válido.");
  }
  const tiempoLimiteMs = opciones.tiempoLimiteMs ?? 15000;
  if (!Number.isFinite(tiempoLimiteMs) || tiempoLimiteMs <= 0) {
    return fallo("peticion_invalida", "El tiempo de espera de la solicitud no es válido.");
  }

  let cuerpo: string | FormData | undefined;
  if (formato === "formulario") {
    if (metodo === "GET" || !esFormulario(opciones.cuerpo)) {
      return fallo("peticion_invalida", "El formulario de la solicitud no tiene un formato válido.");
    }
    cuerpo = opciones.cuerpo;
  } else if (opciones.cuerpo !== undefined) {
    if (metodo === "GET") return fallo("peticion_invalida", "Una consulta GET no admite cuerpo.");
    if (esFormulario(opciones.cuerpo)) {
      return fallo("peticion_invalida", "El formato de los datos no corresponde a esta solicitud.");
    }
    try {
      cuerpo = JSON.stringify(opciones.cuerpo);
      if (cuerpo === undefined) throw new Error();
    } catch {
      return fallo("peticion_invalida", "Los datos de la solicitud no tienen un formato válido.");
    }
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (opciones.claveIdempotencia !== undefined) {
    const moderacion = metodo === "PATCH" && /^\/api\/admin\/publicaciones\/[1-9]\d*\/moderacion$/.test(ruta);
    if (
      (metodo !== "POST" && !moderacion)
      || typeof opciones.claveIdempotencia !== "string"
      || !/^[A-Za-z0-9_-]{1,80}$/.test(opciones.claveIdempotencia)
    ) {
      return fallo("peticion_invalida", "La clave de la solicitud no es válida.");
    }
    headers["Idempotency-Key"] = opciones.claveIdempotencia;
  }
  if (formato === "json" && cuerpo !== undefined) headers["Content-Type"] = "application/json";
  if (!agregarCabeceras(headers, opciones.headers)) {
    return fallo("peticion_invalida", "Las cabeceras de la solicitud no tienen un formato válido.");
  }
  if (opciones.autenticada !== false) {
    if (!estaSupabaseConfigurado()) {
      return fallo("configuracion", "La autenticación todavía no está configurada correctamente.");
    }
    try {
      const { data, error } = await getSupabaseClient().auth.getSession();
      if (error) return fallo("sesion_no_disponible", "No pudimos comprobar tu sesión. Inténtalo otra vez.");
      const token = data.session?.access_token;
      if (!token) return fallo("sin_sesion", "Inicia sesión para continuar.");
      if (opciones.identidadEsperada !== undefined && data.session?.user?.id !== opciones.identidadEsperada) {
        return fallo("sesion_no_disponible", "La cuenta cambió antes de completar la solicitud. Inténtalo otra vez.");
      }
      headers.Authorization = `Bearer ${token}`;
    } catch {
      return fallo("sesion_no_disponible", "No pudimos comprobar tu sesión. Inténtalo otra vez.");
    }
  }

  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), tiempoLimiteMs);
  try {
    const respuesta = await fetch(url.href, {
      method: metodo,
      headers,
      body: cuerpo,
      signal: controlador.signal,
      credentials: "omit",
    });
    if (!respuesta.ok) {
      return await falloRespuesta(respuesta);
    }
    if (respuesta.status === 204) return { exito: true, datos: null, estadoHttp: 204 };
    try {
      const datos: unknown = await respuesta.json();
      return { exito: true, datos, estadoHttp: respuesta.status };
    } catch {
      if (controlador.signal.aborted) return fallo("tiempo_agotado", "El servicio tardó demasiado en responder. Inténtalo otra vez.");
      return fallo("respuesta_invalida", "El servicio devolvió una respuesta que no pudimos interpretar.", respuesta.status);
    }
  } catch {
    return controlador.signal.aborted
      ? fallo("tiempo_agotado", "El servicio tardó demasiado en responder. Inténtalo otra vez.")
      : fallo("red", "No pudimos conectar con el servicio. Revisa tu conexión e inténtalo otra vez.");
  } finally {
    clearTimeout(temporizador);
  }
}
