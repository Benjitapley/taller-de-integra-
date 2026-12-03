"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
type Connection = { id_conexion: number; id_solicitante_FK: number; id_receptor_FK: number; estado: string };
type State = { kind: "loading" | "error" | "own" | "none" | "sent" | "received" | "accepted"; id?: number };
export default function PersonConnection({ userId }: { userId: number }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [pending, setPending] = useState(false);
  const [attempt, retry] = useState(0);
  const busy = useRef(false);
  useEffect(() => {
    const abort = new AbortController();
    void (async () => {
      try {
        const responses = await Promise.all(["/web-api/auth/sesion", ...["aceptadas", "recibidas", "enviadas"].map(view => `/web-api/conexiones?vista=${view}`)].map(url => fetch(url, { cache: "no-store", signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15_000)]) })));
        if (responses.some(response => !response.ok)) throw new Error();
        const [session, ...lists] = await Promise.all(responses.map(response => response.json()));
        if (abort.signal.aborted) return;
        const mine = session.user.id_usuario;
        if (mine === userId) { setState({ kind: "own" }); return; }
        const rows: Connection[] = lists.flat().filter((row: Connection) => (row.id_solicitante_FK === mine && row.id_receptor_FK === userId) || (row.id_receptor_FK === mine && row.id_solicitante_FK === userId));
        const row = rows.find(row => row.estado === "Aceptada") || rows.find(row => row.estado === "Pendiente");
        setState(!row ? { kind: "none" } : { id: row.id_conexion, kind: row.estado === "Aceptada" ? "accepted" : row.id_solicitante_FK === mine ? "sent" : "received" });
      } catch { if (!abort.signal.aborted) setState({ kind: "error" }); }
    })();
    return () => abort.abort();
  }, [userId, attempt]);
  async function send() {
    if (busy.current || state.kind !== "none") return;
    busy.current = true; setPending(true);
    try {
      const response = await fetch("/web-api/conexiones", { method: "POST", headers: { "Content-Type": "application/json", "X-Haycupo-CSRF": "1" }, body: JSON.stringify({ id_receptor_FK: userId }), signal: AbortSignal.timeout(15_000) });
      if (!response.ok) throw new Error();
      setState({ kind: "sent" });
    } catch { setState({ kind: "error" }); }
    finally { busy.current = false; setPending(false); }
  }
  if (state.kind === "loading") return <p role="status">Consultando conexión…</p>;
  if (state.kind === "own") return <Link href="/perfil">Ver mi perfil</Link>;
  if (state.kind === "accepted") return <><p>Ya son contactos</p><Link href={`/mis-conexiones?chat=${state.id}`}>Conversar</Link></>;
  if (state.kind === "received") return <><p>Esta persona te envió una solicitud.</p><Link href="/mis-conexiones">Revisar solicitud recibida</Link></>;
  if (state.kind === "sent") return <><Button disabled>Solicitud enviada</Button><p>Encontrarás la respuesta en Contactos.</p></>;
  if (state.kind === "error") return <><p role="alert">No pudimos confirmar la conexión. Consulta su estado antes de reintentar.</p><Button variant="secondary" onClick={() => { setState({ kind: "loading" }); retry(value => value + 1); }}>Consultar estado</Button></>;
  return <Button disabled={pending} onClick={() => void send()}>{pending ? "Enviando…" : "Enviar solicitud"}</Button>;
}
