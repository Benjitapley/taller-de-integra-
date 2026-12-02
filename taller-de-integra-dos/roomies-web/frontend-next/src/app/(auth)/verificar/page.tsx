import type { Metadata } from "next";
import AuthScreen from "@/features/auth/AuthScreen";
import { authConfig } from "@/lib/auth/gateway";
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Verificar correo | ¿Hay cupo?" };

export default async function VerificationPage({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const query = await searchParams;
  const message = query.estado === "registro-recibido"
    ? "Revisa tu correo e ingresa el código para confirmar tu cuenta."
    : query.estado === "correo-pendiente" ? "Tu cuenta aún no está confirmada. Ingresa el código del correo o usa Reenviar código." : query.estado === "enlace-invalido" ? "Este enlace ya no es válido. Si todavía te falta confirmar el correo, solicita otro enlace." : query.estado === "servicio-no-disponible" ? "No se pudo comprobar el enlace. Intenta nuevamente más tarde." : "";
  return <AuthScreen mode="verify" supabaseAuth={authConfig()?.provider === "supabase"} notice={message} noticeType={["registro-recibido", "correo-pendiente"].includes(String(query.estado)) ? "info" : "error"} />;
}
