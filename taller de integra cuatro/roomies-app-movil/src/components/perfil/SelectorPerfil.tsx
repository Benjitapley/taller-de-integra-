import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { CustomButton } from "@/components/CustomButton";
import { solicitarJson } from "@/services/httpClient";

import { ID_LA_ARAUCANIA } from "@/services/usuariosService";

interface Opcion<T> { valor: T; etiqueta: string }

export function SelectorPerfil<T extends string | number>({ titulo, valor, opciones, deshabilitado, elegir, vacio = "Sin seleccionar" }: {
  titulo: string;
  valor: T | null;
  opciones: Opcion<T>[];
  vacio?: string;
  deshabilitado: boolean;
  elegir: (valor: T | null) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const nombre = opciones.find(opcion => opcion.valor === valor)?.etiqueta ?? (valor === null ? vacio : valor);
  function seleccionar(nuevo: T | null) {
    elegir(nuevo);
    setAbierto(false);
  }
  return (
    <View>
      <CustomButton titulo={titulo + ": " + nombre} variante="contorno" deshabilitado={deshabilitado} onPress={() => setAbierto(!abierto)} />
      {abierto && !deshabilitado && (
        <View>
          <CustomButton titulo={vacio} variante="contorno" onPress={() => seleccionar(null)} />
          {opciones.map(opcion => (
            <CustomButton key={opcion.valor} titulo={opcion.etiqueta} variante={opcion.valor === valor ? "solido" : "contorno"} onPress={() => seleccionar(opcion.valor)} />
          ))}
        </View>
      )}
    </View>
  );
}

export function SelectorUbicacion({ region, valor, elegir, deshabilitado }: {
  region?: number;
  valor: number | null;
  elegir: (valor: number | null) => void;
  deshabilitado: boolean;
}) {
  const [opciones, setOpciones] = useState<Opcion<number>[] | null>(null);
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);
  const titulo = region === undefined ? "Región de interés" : "Comuna de interés";
  useEffect(() => {
    let vigente = true;
    const ruta = region === undefined ? "/api/regiones" : `/api/regiones/${region}/comunas`;
    async function cargar() {
      setError(false);
      setOpciones(null);
      try {
        const resultado = await solicitarJson(ruta, { autenticada: false });
        if (!resultado.exito || !Array.isArray(resultado.datos)) throw Error();
        const filas = region === undefined ? resultado.datos.filter(fila => fila?.id_region === ID_LA_ARAUCANIA) : resultado.datos;
        if (region === undefined && filas.length !== 1) throw Error();
        const lista = filas.map(fila => {
          const id = region === undefined ? fila?.id_region : fila?.id_comuna;
          if (!Number.isSafeInteger(id) || id <= 0 || typeof fila.nombre !== "string" ||
              (region !== undefined && fila.id_region !== undefined && fila.id_region !== region)) throw Error();
          return { valor: id, etiqueta: fila.nombre };
        });
        if (vigente) setOpciones(lista);
      } catch {
        if (vigente) setError(true);
      }
    }
    void cargar();
    return () => { vigente = false; };
  }, [region, intento]);

  if (error) return <CustomButton titulo={titulo + " · Reintentar carga"} variante="contorno" onPress={() => setIntento(i => i + 1)} />;
  if (!opciones) return <Text>Cargando {titulo.toLowerCase()}…</Text>;
  return <SelectorPerfil vacio={region === undefined ? "Sin región" : "Sin comuna"} titulo={titulo} valor={valor} opciones={opciones} elegir={elegir} deshabilitado={deshabilitado} />;
}
