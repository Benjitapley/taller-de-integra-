import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Text, View } from "react-native";
import { PantallaCorreo, styles } from "@/components/auth/PantallaCorreo";
import { CodigoCorreo } from "@/components/auth/CodigoCorreo";
import { CustomInput } from "@/components/CustomInput";
import { CustomButton } from "@/components/CustomButton";
import {
  crearRecuperacion,
  normalizarCorreo,
  type ResultadoCorreo,
} from "@/services/correoAuthService";
import { REQUISITOS_CONTRASENA } from "@/utils/contrasena";

export default function Recuperar() {
  const enlace = Linking.useLinkingURL();
  const params = useLocalSearchParams<{ correo?: string }>();
  // Conservar el enlace original al limpiar su fragmento de la dirección web.
  const [entrada, setEntrada] = useState(() =>
    enlace && /[#?](?:access_token|error|type)=/.test(enlace) ? enlace : null,
  );
  if (
    enlace &&
    /[#?](?:access_token|error|type)=/.test(enlace) &&
    enlace !== entrada
  ) {
    setEntrada(enlace);
  }
  return (
    <FlujoRecuperacion
      key={entrada ?? "correo"}
      entrada={entrada}
      correoInicial={typeof params.correo === "string" ? params.correo : ""}
    />
  );
}

function FlujoRecuperacion({
  entrada,
  correoInicial,
}: {
  entrada: string | null;
  correoInicial: string;
}) {
  const [flujo] = useState(crearRecuperacion);
  const [correo, setCorreo] = useState(correoInicial);
  const [fase, setFase] = useState<
    "correo" | "codigo" | "enlace" | "password" | "listo"
  >(entrada ? "enlace" : "correo");
  const [password, setPassword] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const operacion = useRef(false);
  const montado = useRef(true);
  const solicitud = useRef<Promise<ResultadoCorreo> | null>(null);
  const redirectTo = Linking.createURL("/auth/recuperar");
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      // StrictMode vuelve a montar los efectos inmediatamente.
      setTimeout(() => {
        if (!montado.current) flujo.descartar();
      }, 0);
    };
  }, [flujo]);
  useEffect(() => {
    if (!entrada) return;
    let vigente = true;
    if (!solicitud.current) {
      if (Platform.OS === "web")
        window.history.replaceState(
          window.history.state,
          "",
          window.location.pathname,
        );
      solicitud.current = flujo.abrirEnlace(entrada);
    }
    solicitud.current.then((r) => {
      if (!vigente) return;
      if (Platform.OS === "web") {
        router.setParams({ "#": "" });
        window.history.replaceState(
          window.history.state,
          "",
          window.location.pathname,
        );
      }
      setFase(r.exito ? "password" : "correo");
      if (!r.exito) setError(r.error);
    });
    return () => {
      vigente = false;
    };
  }, [entrada, flujo]);

  async function actuar(actualizar: boolean) {
    if (operacion.current) return;
    operacion.current = true;
    setCargando(true);
    setError("");
    try {
      const r = await (actualizar
        ? flujo.actualizar(password, confirmacion)
        : flujo.solicitar(correo, redirectTo));
      if (!montado.current) return;
      if (!r.exito) setError(r.error);
      else if (actualizar) {
        setPassword("");
        setConfirmacion("");
        setFase("listo");
      } else {
        setCorreo(normalizarCorreo(correo));
        setFase("codigo");
      }
    } finally {
      operacion.current = false;
      if (montado.current) setCargando(false);
    }
  }
  return (
    <PantallaCorreo
      titulo={
        fase === "password"
          ? "Elige tu contraseña nueva"
          : fase === "listo"
            ? "Contraseña actualizada"
            : "Recupera tu contraseña"
      }
      ocupado={cargando || fase === "enlace"}
    >
      {fase === "enlace" && (
        <>
          <ActivityIndicator color="#4B3FCA" />
          <Text style={styles.texto}>Verificando el enlace…</Text>
        </>
      )}
      {fase === "correo" && (
        <>
          <Text style={styles.texto}>
            Ingresa el correo de tu cuenta para solicitar la recuperación.
          </Text>
          <CustomInput
            etiqueta="Correo electrónico"
            icono="mail-outline"
            value={correo}
            onChangeText={setCorreo}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!cargando}
          />
          <CustomButton
            titulo="Enviar correo de recuperación"
            onPress={() => void actuar(false)}
            cargando={cargando}
          />
        </>
      )}
      {fase === "codigo" && (
        <>
          <Text style={styles.texto}>
            Si el correo está registrado, recibirás un mensaje para recuperar tu
            cuenta.
          </Text>
          <CodigoCorreo
            alOcupar={setCargando}
            correo={correo}
            recienEnviado
            verificar={(c) => flujo.verificar(correo, c)}
            reenviar={() => flujo.solicitar(correo, redirectTo)}
            alVerificar={() => {
              setError("");
              setFase("password");
            }}
          />
          <CustomButton
            titulo="Usar otro correo"
            deshabilitado={cargando}
            variante="contorno"
            onPress={() => {
              setError("");
              setFase("correo");
            }}
          />
        </>
      )}
      {fase === "password" && (
        <View style={{ gap: 12 }}>
          <Text style={styles.texto}>
            Tu correo fue verificado. Guarda una contraseña nueva para recuperar
            el acceso.
          </Text>
          <CustomInput
            etiqueta="Nueva contraseña"
            icono="lock-closed-outline"
            esContrasena
            value={password}
            onChangeText={setPassword}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            editable={!cargando}
            ayuda={REQUISITOS_CONTRASENA}
          />
          <CustomInput
            etiqueta="Confirmar contraseña nueva"
            icono="lock-closed-outline"
            esContrasena
            value={confirmacion}
            onChangeText={setConfirmacion}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            editable={!cargando}
          />
          <CustomButton
            titulo="Guardar contraseña"
            onPress={() => void actuar(true)}
            cargando={cargando}
          />
        </View>
      )}
      {fase === "listo" && (
        <Text style={styles.aviso}>
          La contraseña se guardó. Ya puedes iniciar sesión con ella.
        </Text>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
    </PantallaCorreo>
  );
}
