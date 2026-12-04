import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { CustomInput } from "@/components/CustomInput";
import { CustomButton } from "@/components/CustomButton";
import type { ResultadoCorreo } from "@/services/correoAuthService";
import { styles } from "./PantallaCorreo";

export function CodigoCorreo({
  correo,
  verificar,
  reenviar,
  alVerificar,
  recienEnviado = false,
  alOcupar,
}: {
  correo: string;
  verificar: (codigo: string) => Promise<ResultadoCorreo>;
  reenviar: () => Promise<ResultadoCorreo>;
  alVerificar: () => void;
  recienEnviado?: boolean;
  alOcupar?: (ocupado: boolean) => void;
}) {
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [cargando, setCargando] = useState(false);
  const [espera, setEspera] = useState(recienEnviado ? 60 : 0);
  const ocupado = useRef(false);
  const vigente = useRef(true);
  useEffect(() => {
    vigente.current = true;
    return () => {
      vigente.current = false;
    };
  }, []);
  useEffect(() => {
    if (!espera) return;
    const timer = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [espera]);
  async function enviar(reenvio: boolean) {
    if (ocupado.current || (reenvio && espera)) return;
    ocupado.current = true;
    alOcupar?.(true);
    setCargando(true);
    setError("");
    setAviso("");
    try {
      const resultado = await (reenvio ? reenviar() : verificar(codigo));
      if (!vigente.current) return;
      if (!resultado.exito) setError(resultado.error);
      else if (reenvio) {
        setCodigo("");
        setEspera(60);
        setAviso(
          "Si corresponde, recibirás otro correo. Usa el código más reciente.",
        );
      } else {
        setCodigo("");
        alVerificar();
      }
    } catch {
      if (vigente.current)
        setError("No pudimos completar la operación. Inténtalo de nuevo.");
    } finally {
      ocupado.current = false;
      if (vigente.current) {
        setCargando(false);
        alOcupar?.(false);
      }
    }
  }
  return (
    <View style={{ width: "100%", gap: 12 }}>
      <Text style={styles.texto}>
        Revisa {correo} y la carpeta de spam. Ingresa el código completo del
        correo.
      </Text>
      <CustomInput
        etiqueta="Código de verificación"
        icono="key-outline"
        mostrarIconoInterior={false}
        value={codigo}
        onChangeText={setCodigo}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        autoCorrect={false}
        autoCapitalize="none"
        maxLength={10}
        editable={!cargando}
        placeholder="Código del correo"
      />
      {!!error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      {!!aviso && (
        <Text accessibilityLiveRegion="polite" style={styles.aviso}>
          {aviso}
        </Text>
      )}
      <CustomButton
        titulo="Verificar código"
        cargando={cargando}
        deshabilitado={!/^\d{6,10}$/.test(codigo.trim())}
        onPress={() => void enviar(false)}
      />
      <CustomButton
        titulo={
          espera ? "Reenviar código en " + espera + " s" : "Reenviar código"
        }
        variante="contorno"
        deshabilitado={cargando || espera > 0}
        onPress={() => void enviar(true)}
      />
    </View>
  );
}
