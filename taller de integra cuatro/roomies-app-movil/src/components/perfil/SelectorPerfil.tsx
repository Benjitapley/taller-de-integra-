import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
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
      <Text style={styles.etiqueta}>{titulo}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={titulo + ": " + nombre}
        accessibilityState={{ expanded: abierto && !deshabilitado, disabled: deshabilitado }}
        disabled={deshabilitado} onPress={() => setAbierto(!abierto)}
        style={[styles.campo, abierto && styles.activo]}>
        <Text style={styles.valor}>{nombre}</Text>
        <Ionicons name={abierto ? "chevron-up" : "chevron-down"} size={18} color="#565B68" />
      </Pressable>
      {abierto && !deshabilitado && (
        <View style={styles.lista}>
          {[{ valor: null, etiqueta: vacio }, ...opciones].map(opcion => (
            <Pressable key={opcion.valor ?? "vacio"} accessibilityRole="button"
              accessibilityState={{ selected: opcion.valor === valor }}
              style={({ pressed }) => [styles.fila, (pressed || opcion.valor === valor) && styles.seleccionada]}
              onPress={() => seleccionar(opcion.valor)}>
              <Text style={styles.valor}>{opcion.etiqueta}</Text>
              {opcion.valor === valor && <Ionicons name="checkmark" size={18} color="#4F46E5" />}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  etiqueta: { marginBottom: 5, fontSize: 14, fontWeight: "600", color: "#374151" },
  campo: { flexDirection: "row", alignItems: "center", minHeight: 44, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: "#D1D5DB" },
  activo: { borderColor: "#4F46E5" },
  valor: { flex: 1, fontSize: 14, color: "#111827" },
  lista: { borderRadius: 10, borderWidth: 1, borderColor: "#D1D5DB", marginTop: 4, overflow: "hidden" },
  fila: { flexDirection: "row", alignItems: "center", minHeight: 44, paddingHorizontal: 12 },
  seleccionada: { backgroundColor: "#F1F0FF" },
});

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
