"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
import Icon from "@/components/ui/Icon";
import type { AdministrationMessage, AdministrationPage } from "./contracts";
import styles from "./administration.module.css";
const date = new Intl.DateTimeFormat("es-CL", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Santiago" });

export default function AdministrationInbox() {
  const [messages, setMessages] = useState<AdministrationMessage[]>([]), [cursor, setCursor] = useState<string | null>(null);
  const [target, setTarget] = useState<{ cursor: string | null; attempt: number }>({ cursor: null, attempt: 0 });
  const [loading, setLoading] = useState(true), [error, setError] = useState(""), [readError, setReadError] = useState(false), [denied, setDenied] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const olderLoaded = useRef(false), pending = useRef(false);
  useEffect(() => {
    const controller = new AbortController(); pending.current = true;
    const query = new URLSearchParams({ limite: "30" }); if (target.cursor) query.set("cursor", target.cursor);
    void (async () => {
      try {
        const response = await fetch("/web-api/administracion/avisos?" + query, { cache: "no-store", credentials: "same-origin", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) });
        if ([401,403].includes(response.status)) { setMessages([]); setDenied(true); throw new Error("Inicia sesión con la cuenta que recibió estos avisos."); }
        if (!response.ok) throw new Error("No se pudieron cargar los avisos. Conservamos los mensajes anteriores.");
        const page: AdministrationPage = await response.json(); if (controller.signal.aborted) return;
        setDenied(false); setError(""); setReadError(false); setLoaded(true);
        if (target.cursor) olderLoaded.current = true;
        setMessages(previous => [...new Map([...previous, ...page.items].map(item => [item.id_mensaje, item])).values()].sort((a,b) => a.id_mensaje-b.id_mensaje));
        if (target.cursor || !olderLoaded.current) setCursor(page.siguiente_cursor);
        const unread = page.items.filter(item => !item.leido).map(item => item.id_mensaje);
        if (unread.length && document.visibilityState === "visible") {
          try {
            const marked = await fetch("/web-api/administracion/avisos/lectura", { method: "PATCH", credentials: "same-origin", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]), headers: { "Content-Type": "application/json", "X-Haycupo-CSRF": "1" }, body: JSON.stringify({ ids: unread }) });
            if ([401,403].includes(marked.status)) {
              if (!controller.signal.aborted) { setMessages([]); setDenied(true); setError("Inicia sesión con la cuenta que recibió estos avisos."); }
              return;
            }
            if (!marked.ok) throw new Error();
            if (!controller.signal.aborted) { setMessages(previous => previous.map(item => unread.includes(item.id_mensaje) ? { ...item, leido: true } : item)); setReadError(false); }
          } catch { if (!controller.signal.aborted) setReadError(true); }
        }
      } catch (value) { if (!controller.signal.aborted) setError(value instanceof Error ? value.message : "No se pudieron actualizar los avisos."); }
      finally { if (!controller.signal.aborted) { pending.current = false; setLoading(false); } }
    })();
    return () => controller.abort();
  }, [target]);
  function load(next: string | null = null) {
    if (pending.current) return;
    pending.current = true; setLoading(true); setError(""); setTarget(previous => ({ cursor: next, attempt: previous.attempt + 1 }));
  }
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible" && !pending.current) { pending.current = true; setLoading(true); setTarget(previous => ({ cursor: null, attempt: previous.attempt + 1 })); } };
    const timer = window.setInterval(refresh, 30_000); window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  return <main className={styles.page}><Link href="/chat">‹ Volver a Chat</Link>
    <section className={styles.conversation} aria-label="Avisos de Administración de Roomies">
      <header className={styles.header}><span className={styles.systemIcon}><Icon name="file" size={26} /></span><div><h1>Administración de Roomies</h1><p>Canal del sistema · Solo avisos</p></div><Button variant="secondary" disabled={loading} onClick={() => load()}>Actualizar avisos</Button></header>
      <p className={styles.notice}>Aquí recibes el resultado de tus reportes. Este canal no admite respuestas.</p>
      {error && <div className={styles.loadError}><p role="alert">{error}</p>{denied ? <Link href="/">Iniciar sesión</Link> : <Button variant="secondary" disabled={loading} onClick={() => load(target.cursor)}>Reintentar avisos</Button>}</div>}
      {readError && <p role="status" className={styles.loadError}>Los mensajes se cargaron, pero no pudimos marcarlos como leídos. Actualiza los avisos para reintentar.</p>}
      <div className={styles.messages}>
        {cursor && !denied && <Button variant="secondary" disabled={loading} onClick={() => load(cursor)}>Ver avisos anteriores</Button>}
        {loading && <p role="status">Actualizando avisos…</p>}
        {loaded && !messages.length && !error && <p className={styles.empty}>Todavía no tienes avisos. Cuando termine la revisión de uno de tus reportes, recibirás aquí el resultado.</p>}
        <ol className={styles.messageList}>{messages.map(message => <li key={message.id_mensaje} className={styles.bubble}>
          <div className={styles.bubbleHeading}><strong>Resultado de tu reporte #{message.id_reporte}</strong>{!message.leido && <span className={styles.newLabel}>Nuevo</span>}</div>
          <p>{message.texto}</p><time dateTime={message.fecha}>{date.format(new Date(message.fecha))}</time>
        </li>)}</ol>
      </div>
      <footer className={styles.footer}><Icon name="file" size={17} /><span>Los mensajes se envían automáticamente desde Roomies.</span></footer>
    </section>
  </main>;
}
