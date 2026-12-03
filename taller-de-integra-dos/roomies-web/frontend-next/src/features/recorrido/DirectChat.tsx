"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import styles from "./recorrido.module.css";

type Message = { id_mensaje: number; id_emisor: number; nombre_emisor: string; contenido: string; fecha: string };
function failureMessage(status: number) {
  if (status === 401) return "Tu sesión venció. Inicia sesión nuevamente.";
  if (status === 403) return "Esta conversación requiere contactos aceptados.";
  return "El servicio de chat no está disponible temporalmente. Volveremos a intentarlo.";
}

export default function DirectChat({ id, name, currentUser }: { id: number; name: string; currentUser: number }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [content, setContent] = useState("");
  const [error, setError] = useState("");
  const [available, setAvailable] = useState(false);
  const [sending, setSending] = useState(false);
  const [before, setBefore] = useState<number | null>(null);
  const [older, setOlder] = useState(false);
  const operation = useRef<string | null>(null), busy = useRef(false), initialized = useRef(false);
  const authorizationEpoch = useRef(0);
  function merge(rows: Message[]) {
    setMessages(previous => [...new Map([...previous, ...rows].map(row => [row.id_mensaje, row])).values()].sort((a, b) => a.id_mensaje - b.id_mensaje));
  }
  function handleFailure(status: number) {
    setAvailable(false);
    if (status === 401 || status === 403) {
      authorizationEpoch.current += 1;
      setMessages([]);
      setBefore(null);
      initialized.current = false;
    }
    return failureMessage(status);
  }
  useEffect(() => {
    const controller = new AbortController();
    let checking = false;
    async function load() {
      if (checking) return;
      checking = true;
      const epoch = authorizationEpoch.current;
      try {
        const response = await fetch(`/web-api/conexiones/${id}/mensajes`, {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
        });
        if (controller.signal.aborted || epoch !== authorizationEpoch.current) return;
        if (!response.ok) { setError(handleFailure(response.status)); return; }
        const page = await response.json();
        if (!controller.signal.aborted && epoch === authorizationEpoch.current) {
          merge(page.items);
          if (!initialized.current) { setBefore(page.antes); initialized.current = true; }
          setAvailable(true);
          setError("");
        }
      } catch {
        if (!controller.signal.aborted && epoch === authorizationEpoch.current) setError(handleFailure(503));
      } finally { checking = false; }
    }
    const resume = () => { if (document.visibilityState === "visible") void load(); };
    void load();
    const interval = setInterval(resume, 3000);
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      controller.abort(); clearInterval(interval);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [id]);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy.current || !available || !content.trim()) return;
    busy.current = true; setSending(true); setError("");
    operation.current ??= crypto.randomUUID();
    const epoch = authorizationEpoch.current;
    try {
      const response = await fetch(`/web-api/conexiones/${id}/mensajes`, {
        method: "POST", headers: { "Content-Type": "application/json", "X-Haycupo-CSRF": "1" },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({ contenido: content.trim(), id_cliente: operation.current }),
      });
      if (epoch !== authorizationEpoch.current) return;
      if (!response.ok) {
        if ([401, 403, 404, 502, 503, 504].includes(response.status)) throw new Error(handleFailure(response.status));
        throw new Error((await response.json()).detail);
      }
      const message = await response.json();
      if (epoch !== authorizationEpoch.current) return;
      merge([message]); setContent(""); operation.current = null;
    } catch (failure) { setError(failure instanceof Error ? failure.message : "No se confirmó el envío. Reintenta sin cambiar el mensaje."); }
    finally { busy.current = false; setSending(false); }
  }
  async function more() {
    if (!before || older || !available) return;
    setOlder(true);
    const epoch = authorizationEpoch.current;
    try {
      const response = await fetch(`/web-api/conexiones/${id}/mensajes?antes=${before}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      if (epoch !== authorizationEpoch.current) return;
      if (!response.ok) throw new Error(handleFailure(response.status));
      const page = await response.json();
      if (epoch !== authorizationEpoch.current) return;
      merge(page.items); setBefore(page.antes);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "No pudimos cargar mensajes anteriores."); }
    finally { setOlder(false); }
  }
  return <Card className={styles.chatCard}>
    <div className={styles.chatHeading}><h2>Conversación con {name}</h2></div>
    {error && <p role="alert">{error}</p>}
    {before && available && <Button disabled={older} onClick={() => void more()}>Mensajes anteriores</Button>}
    <div className={styles.messageList} role="log" aria-label="Mensajes privados">
      {!messages.length && available && <p>Todavía no hay mensajes. Saluda a tu contacto.</p>}
      {messages.map(message => <article key={message.id_mensaje} className={`${styles.message} ${message.id_emisor === currentUser ? styles.myMessage : ""}`}><strong>{message.nombre_emisor}</strong><p>{message.contenido}</p><time dateTime={message.fecha}>{new Date(message.fecha).toLocaleString("es-CL")}</time></article>)}
    </div>
    <form className={styles.composer} onSubmit={send}>
      <label htmlFor="direct-message">Mensaje a {name}</label>
      <textarea id="direct-message" rows={2} maxLength={2000} disabled={!available || sending} value={content} onChange={event => { setContent(event.target.value); operation.current = null; }} placeholder="Escribe un mensaje…" />
      <div className={styles.formFooter}><small>Solo visible para ustedes dos · Se actualiza cada 3 segundos</small><Button type="submit" disabled={!available || sending || !content.trim()}>{sending ? "Enviando…" : "Enviar mensaje"}</Button></div>
    </form>
  </Card>;
}
