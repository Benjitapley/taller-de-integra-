"use client";
import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
import { ApplicationRequestError, applicationRequest, mutateApplication } from "./application-client";
import type { Application, CursorPage } from "./application-contract";
import styles from "./applications.module.css";

export default function PostulateButton({ id }: { id: number }) {
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [message, setMessage] = useState("");
  const [motive, setMotive] = useState("");
  const busy = useRef(false);
  const key = useRef<string>(null);
  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || submitted) return;
    if (!motive.trim()) { setMessage("Escribe por qué te interesa este arriendo."); return; }
    busy.current = true;
    setPending(true); setMessage("");
    try {
      key.current ??= crypto.randomUUID();
      await mutateApplication<Application>("POST", { publicacion: id, motivo_postulante: motive.trim() }, key.current);
      setSubmitted(true);
      setMessage("Postulación enviada.");
    } catch (error) {
      if (error instanceof ApplicationRequestError && error.status !== 409 && error.status < 500) {
        setMessage(error.message);
        return;
      }
      const list = await applicationRequest<CursorPage<Application>>("/web-api/postulaciones").catch(() => null);
      if (list?.items.some(item => item.id_publicacion === id && ["Pendiente", "Preseleccionada", "Aceptada"].includes(item.estado))) {
        setSubmitted(true);
        setMessage("La postulación aparece en Mis postulaciones.");
      } else {
        setMessage(error instanceof ApplicationRequestError && error.status === 409
          ? error.message : "No se confirmó el envío. Revisa Mis postulaciones antes de repetirlo.");
      }
    } finally { busy.current = false; setPending(false); }
  }
  return <form className={styles.postulationForm} onSubmit={apply}>
    <label>Motivo de tu postulación<textarea aria-label="Motivo de tu postulación" value={motive} required minLength={1} maxLength={1000} rows={4} placeholder="Cuéntale al arrendador por qué quieres vivir aquí…" disabled={pending || submitted} onChange={event => { setMotive(event.target.value); key.current = null; }} /></label>
    <small>{motive.length}/1000 caracteres. Tu motivo lo verá el arrendador.</small>
    <Button type="submit" disabled={pending || submitted}>{pending ? "Enviando…" : submitted ? "Postulación enviada" : "Postular al arriendo"}</Button>
    {message && <p role="status">{message}</p>}<p><Link href="/mis-postulaciones">Ver mis postulaciones</Link></p>
  </form>;
}
