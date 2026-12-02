"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import styles from "./contact-publisher.module.css";

export default function ContactPublisherButton({ userId, label = "Contactar usuario" }: { userId: number | null; label?: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  async function connect() {
    if (!userId || state === "sending" || state === "sent") return;
    setState("sending");
    try {
      const response = await fetch("/web-api/conexiones", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-Haycupo-CSRF": "1" },
        body: JSON.stringify({ id_receptor_FK: userId }), signal: AbortSignal.timeout(12_000),
      });
      if (response.status === 401) { router.replace("/"); return; }
      setState(response.ok ? "sent" : "error");
    } catch { setState("error"); }
  }
  return <div>
    <Button className={styles.primaryAction} disabled={!userId || state === "sending" || state === "sent"} onClick={() => void connect()}>
      {state === "sending" ? "Enviando solicitud…" : state === "sent" ? "Solicitud enviada" : label}
    </Button>
    <p>{state === "sent" ? <>La solicitud fue enviada. Revisa la respuesta en <a href="/mis-conexiones">Mis conexiones</a>.</> : state === "error" ? "No se pudo enviar. Comprueba Mis conexiones antes de intentarlo otra vez." : "Envía una solicitud para conocer a quien publicó el aviso. La respuesta aparece en Mis conexiones."}</p>
  </div>;
}
