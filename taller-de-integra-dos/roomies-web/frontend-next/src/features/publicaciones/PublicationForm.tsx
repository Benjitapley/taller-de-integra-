"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Icon from "@/components/ui/Icon";
import { validatePublicationForm, publicationError, publicationImageLimit, type PublicationError } from "./validation";
import PublicationErrorNotice from "./PublicationErrorNotice";
import { emptySelection } from "./PublicationPreview";
import PublicationReview from "./PublicationReview";
import PublicationInformationFields from "./PublicationInformationFields";
import { setPublicationRules } from "./PublicationRules";
import { readPublicationDraft, storePublicationDraft, type PublicationDraft } from "./publication-draft";
import styles from "./publication-wizard.module.css";
import { publicationPriceMax, publicationCapacityMax, boundedNumber, type PublicationKind } from "./publication-limits";

export default function PublicationForm({ kind, onBack }: { kind: PublicationKind; onBack: () => void }) {
  const shared = kind === "Compartida";
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const operation = useRef<string | null>(null);
  const busy = useRef(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [pending, setPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<PublicationError | null>(null);
  const [selection, setSelection] = useState(emptySelection);
  const [preview, setPreview] = useState<FormData | null>(null);
  const [owner, setOwner] = useState<number | null>(null);
  const [author, setAuthor] = useState("");
  const [draft, setDraft] = useState<PublicationDraft | null>(null);
  const [restored, setRestored] = useState<PublicationDraft | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch("/web-api/auth/sesion", { cache: "no-store" });
        if (!response.ok) return;
        const session = await response.json();
        if (!active) return;
        setAuthor(session.user?.nombre ?? "");
        if (Number.isSafeInteger(session.user?.id_usuario) && session.user.id_usuario > 0) {
          setOwner(session.user.id_usuario);
          const saved = await readPublicationDraft(session.user.id_usuario, kind);
          if (active) setDraft(saved);
        }
      } catch { /* Publishing remains available if browser draft storage is unavailable. */ }
    }
    void load();
    return () => { active = false; };
  }, [kind]);

  const resetSubmission = () => { operation.current = null; setNotice(""); };
  function publicationForm() {
    const form = new FormData(formRef.current!);
    form.set("tipo", kind);
    setPublicationRules(form);
    return form;
  }
  function changeStep(next: 1 | 2) {
    setStep(next); setError(null);
    requestAnimationFrame(() => { heading.current?.focus(); heading.current?.scrollIntoView({ block: "start" }); });
  }
  function continueToReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step !== 1 || busy.current) return;
    const form = publicationForm();
    const validationError = validatePublicationForm(form);
    if (validationError) { setError(publicationError(422, { mensaje: validationError })); return; }
    const commune = formRef.current!.querySelector<HTMLSelectElement>("select[data-publication-commune]");
    form.set("nombre_comuna", commune?.selectedOptions[0]?.text ?? "");
    setPreview(form); changeStep(2);
  }
  async function saveDraft() {
    if (!owner || busy.current) return;
    if (selection.files.length > 5 || selection.files.some(file => file.size > publicationImageLimit || !file.size || !["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
      setError(publicationError(422, { mensaje: "Revisa las fotografías: hasta 5 imágenes JPG, PNG o WebP de máximo 5 MB cada una." })); return;
    }
    busy.current = true; setSaving(true); setError(null);
    const form = new FormData(formRef.current!);
    const fields = Object.fromEntries([...form.entries()].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
    const saved = { fields, files: selection.files, savedAt: new Date().toISOString() };
    try {
      await storePublicationDraft(owner, saved, kind); setDraft(null);
      setNotice("Borrador guardado con tus fotos en este navegador. Puedes recuperarlo cuando vuelvas a Publicar con esta cuenta.");
    } catch { setError(publicationError(503, { mensaje: "No pudimos guardar el borrador en este navegador. Tus datos siguen en el formulario." })); }
    finally { busy.current = false; setSaving(false); }
  }
  function restoreDraft() {
    if (!draft) return;
    setRestored({ ...draft, fields: { ...draft.fields, precio: boundedNumber(draft.fields.precio ?? "", 0, publicationPriceMax), cupos_totales: boundedNumber(draft.fields.cupos_totales ?? "", 1, publicationCapacityMax) } }); setSelection({ retained: [], files: draft.files }); setDraft(null);
    setNotice("Borrador recuperado. Revisa los datos antes de continuar."); operation.current = null;
  }
  async function publish() {
    if (step !== 2 || !preview || busy.current) return;
    busy.current = true; setPending(true); setError(null);
    const form = publicationForm();
    const validationError = validatePublicationForm(form);
    if (validationError) { busy.current = false; setPending(false); changeStep(1); setError(publicationError(422, { mensaje: validationError })); return; }
    try {
      const response = await fetch("/web-api/publicaciones", {
        method: "POST", body: form, credentials: "same-origin",
        headers: { "X-Haycupo-CSRF": "1", "Idempotency-Key": operation.current ??= crypto.randomUUID() }, signal: AbortSignal.timeout(25_000),
      });
      if (!response.ok) { setError(publicationError(response.status, await response.json().catch(() => null))); return; }
      const saved = await response.json();
      if (!Number.isSafeInteger(saved?.id_publicacion) || saved.id_publicacion < 1) { setError(publicationError(503, null)); return; }
      if (owner) await storePublicationDraft(owner, null, kind).catch(() => {});
      router.push("/publicaciones/" + saved.id_publicacion);
    } catch { setError(publicationError(503, null)); }
    finally { busy.current = false; setPending(false); }
  }

  const values = restored?.fields ?? {};
  return <section className={styles.wizard} aria-busy={pending || saving}>
    <header className={styles.header}>
      <button type="button" aria-label={step === 2 ? "Volver a información" : "Cambiar tipo de publicación"} disabled={pending || saving} onClick={() => step === 2 ? changeStep(1) : onBack()}>‹</button>
      <div><h1 ref={heading} tabIndex={-1}>{step === 1 ? "Crear publicación" : "Vista previa"}</h1><p>{step === 1 ? shared ? "Comparte una oportunidad y encuentra con quién arrendar." : "Ofrece tu propiedad o un espacio que arriendas." : "Así verán otros usuarios tu publicación."}</p></div>
    </header>
    <ol className={styles.steps} aria-label="Pasos para publicar">
      {["Información", "Revisar y publicar"].map((label, index) => <li key={label} aria-current={step === index + 1 ? "step" : undefined} className={step === index + 1 ? styles.currentStep : ""}><span>{index + 1}</span><strong>{label}</strong></li>)}
    </ol>
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    {draft && step === 1 && <div className={styles.draftBanner}><p>Tienes un borrador guardado en este navegador.</p><Button variant="secondary" onClick={restoreDraft}>Recuperar borrador</Button></div>}
    <div className={styles.layout}>
      <div className={styles.mainColumn}>
        <form ref={formRef} className={styles.form} hidden={step !== 1} onSubmit={continueToReview} onChange={resetSubmission}>
          <fieldset disabled={pending || saving} key={restored?.savedAt ?? "new"}>
            <legend>{shared ? "Publicación compartida" : "Publicación de arriendo"}</legend>
            <p className={styles.intro}>{shared ? "Cuenta qué lugar encontraste o estás buscando y cuántas personas necesitas para compartirlo." : "Completa la información del espacio que ofreces como arrendador."}</p>
            <PublicationInformationFields kind={kind} values={values} initialFiles={restored?.files} resetSubmission={resetSubmission} setSelection={setSelection} />
          </fieldset>
          <div className={styles.formFooter}><Button variant="secondary" disabled={!owner || saving} onClick={() => void saveDraft()}>{saving ? "Guardando…" : "Guardar borrador"}</Button><Button type="submit" disabled={saving}>Continuar</Button></div>
        </form>
        {step === 2 && preview && <PublicationReview form={preview} selection={selection} author={author} />}
      </div>
      <aside className={styles.aside}>
        <section className={styles.infoCard}>
          <h2><span aria-hidden="true">ⓘ</span> {step === 1 ? "Todo listo en dos pasos" : "Al publicar tu anuncio"}</h2>
          {step === 1 ? <p>{shared ? "Comparte un lugar que encontraste o describe lo que buscas. Esta oportunidad te ayuda a encontrar compañeros; no te convierte en arrendador ni recibe postulaciones de arriendo." : "Completa la información y agrega tus fotos aquí. Al continuar podrás revisar cómo se verá tu publicación antes de publicarla."}</p> : <ul className={styles.benefits}><li><Icon name="home" /><div><strong>Será visible para la comunidad</strong><p>Tu publicación aparecerá en las búsquedas.</p></div></li><li><Icon name="user" /><div><strong>{shared ? "Podrán contactarte" : "Podrás recibir postulaciones"}</strong><p>{shared ? "Conecta con personas que quieren compartir el lugar." : "Revisa las solicitudes de las personas interesadas."}</p></div></li><li><Icon name="file" /><div><strong>Podrás editar o cerrar el aviso</strong><p>Administra tu publicación desde Mis publicaciones.</p></div></li></ul>}
        </section>
        <section className={styles.promoCard}><span aria-hidden="true">🏡</span><h2>{step === 1 ? "Comparte un buen lugar" : "Un buen anuncio atrae mejores roomies"}</h2><p>{step === 1 ? "Mientras más clara sea la información y las fotos, más fácil será encontrar personas compatibles." : "Revisa que la información, fotos y precio sean correctos antes de publicar."}</p></section>
      </aside>
    </div>
    <PublicationErrorNotice error={error} />
    {step === 2 && <div className={styles.reviewFooter}><Button variant="secondary" disabled={pending || saving || !owner} onClick={() => void saveDraft()}>{saving ? "Guardando…" : "Guardar borrador"}</Button><div><Button variant="secondary" disabled={pending || saving} onClick={() => changeStep(1)}>Volver a editar</Button><Button disabled={pending || saving} onClick={() => void publish()}>{pending ? "Publicando…" : "Publicar ahora"}</Button></div></div>}
    {pending && <p role="status">Publicando el aviso y subiendo sus fotografías…</p>}
  </section>;
}
