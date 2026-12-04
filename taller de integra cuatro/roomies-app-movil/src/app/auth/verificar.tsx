import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";
import { CodigoCorreo } from "@/components/auth/CodigoCorreo";
import { PantallaCorreo, styles } from "@/components/auth/PantallaCorreo";
import { CustomInput } from "@/components/CustomInput";
import {
  verificarRegistro,
  reenviarConfirmacion,
} from "@/services/correoAuthService";

export default function Verificar() {
  const params = useLocalSearchParams<{ correo?: string }>();
  const [correo, setCorreo] = useState(
    typeof params.correo === "string" ? params.correo : "",
  );
  const [cargando, setCargando] = useState(false);
  return (
    <PantallaCorreo titulo="Confirma tu correo" ocupado={cargando}>
      <Text style={styles.texto}>
        Si tu registro sigue pendiente, confirma tu dirección con el código que
        recibiste.
      </Text>
      <CustomInput
        etiqueta="Correo electrónico"
        icono="mail-outline"
        value={correo}
        editable={!cargando}
        onChangeText={setCorreo}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
      />
      <CodigoCorreo
        alOcupar={setCargando}
        key={correo}
        correo={correo}
        verificar={(c) => verificarRegistro(correo, c)}
        reenviar={() =>
          reenviarConfirmacion(correo, Linking.createURL("/auth/callback"))
        }
        alVerificar={() => router.replace("/(tabs)")}
      />
    </PantallaCorreo>
  );
}
