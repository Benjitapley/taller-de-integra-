import { useCallback, useEffect, useMemo, useState } from "react";
import { REGION_INICIAL } from "@/constants/contratoPublicacion";
import { obtenerComunas, obtenerRegiones, type Comuna, type Region } from "@/services/regionesService";

type Carga<T> = { clave: string; datos?: T[]; error?: string };

interface Props {
  idRegion: string;
  idComuna: string;
  activo: boolean;
  onFijar: (cambios: Partial<{
    idRegion: string;
    nombreRegion: string;
    idComuna: string;
    nombreComuna: string;
  }>) => void;
}

export function useUbicacionPublicacion({ idRegion, idComuna, activo, onFijar }: Props) {
  const [intentoRegiones, setIntentoRegiones] = useState(0);
  const [intentoComunas, setIntentoComunas] = useState(0);
  const [cargaRegiones, setCargaRegiones] = useState<Carga<Region> | null>(null);
  const [cargaComunas, setCargaComunas] = useState<Carga<Comuna> | null>(null);
  const claveRegiones = String(intentoRegiones);
  const claveComunas = `${idRegion}:${intentoComunas}`;

  useEffect(() => {
    if (!activo) return;
    let vigente = true;
    obtenerRegiones().then((r) => {
      if (vigente) setCargaRegiones(r.exito
        ? { clave: claveRegiones, datos: r.datos }
        : { clave: claveRegiones, error: "No pudimos cargar las regiones." });
    });
    return () => { vigente = false; };
  }, [activo, claveRegiones]);

  useEffect(() => {
    const region = Number(idRegion);
    if (!activo || !idRegion || !Number.isSafeInteger(region)) return;
    let vigente = true;
    obtenerComunas(region).then((r) => {
      if (vigente) setCargaComunas(r.exito
        ? { clave: claveComunas, datos: r.datos }
        : { clave: claveComunas, error: "No pudimos cargar las comunas." });
    });
    return () => { vigente = false; };
  }, [activo, idRegion, claveComunas]);

  const regionesActuales = cargaRegiones?.clave === claveRegiones ? cargaRegiones : null;
  const comunasActuales = idRegion && cargaComunas?.clave === claveComunas ? cargaComunas : null;
  const regiones = useMemo(() => regionesActuales?.datos ?? [], [regionesActuales]);
  const comunas = useMemo(() => comunasActuales?.datos ?? [], [comunasActuales]);

  useEffect(() => {
    if (activo && !idRegion && regiones.length) {
      const inicial = regiones.find((r) =>
        r.nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() ===
        REGION_INICIAL.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(),
      );
      if (inicial) onFijar({ idRegion: String(inicial.idRegion), nombreRegion: inicial.nombre });
    }
  }, [activo, idRegion, regiones, onFijar]);

  useEffect(() => {
    if (idComuna && comunasActuales?.datos && !comunasActuales.datos.some((c) => String(c.idComuna) === idComuna)) {
      onFijar({ idComuna: "", nombreComuna: "" });
    }
  }, [idComuna, comunasActuales, onFijar]);

  const elegirRegion = useCallback((id: number, nombre: string) => {
    if (String(id) === idRegion) return;
    onFijar({
      idRegion: String(id),
      nombreRegion: nombre,
      idComuna: "",
      nombreComuna: "",
    });
  }, [idRegion, onFijar]);

  const elegirComuna = useCallback((id: number, nombre: string) => {
    onFijar({ idComuna: String(id), nombreComuna: nombre });
  }, [onFijar]);

  return {
    regiones,
    comunas,
    cargandoRegiones: activo && !regionesActuales,
    cargandoComunas: activo && !!idRegion && !comunasActuales,
    errorRegiones: regionesActuales?.error ?? (regionesActuales && !regiones.length && !idRegion
      ? `No encontramos ${REGION_INICIAL} en el catálogo.` : undefined),
    errorComunas: comunasActuales?.error,
    reintentarRegiones: () => setIntentoRegiones((n) => n + 1),
    reintentarComunas: () => setIntentoComunas((n) => n + 1),
    elegirRegion,
    elegirComuna,
  };
}
