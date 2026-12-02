"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import PageHeader from "@/components/layout/PageHeader";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";

import styles from "./publication-wizard.module.css";
import PublicationErrorNotice from "./PublicationErrorNotice";
import { emptySelection } from "./PublicationPreview";
import PublicationInformationFields from "./PublicationInformationFields";
import PublicationReview from "./PublicationReview";
import { type PublicationImage } from "./ImageFields";
import { validatePublicationForm, publicationError, type PublicationError } from "./validation";
import { setPublicationRules } from "./PublicationRules";
import { boundedNumber, publicationPriceMax, publicationCapacityMax, type PublicationKind } from "./publication-limits";

type Publication = {
  autor?: { nombre?: string };
  id_publicacion: number;
  id_region?: number;
  id_comuna?: number;
  imagenes?: PublicationImage[];
  reglas?: string[];
  reglas_arrendador?: string[];
  region?: { id: number; nombre: string } | null;
  comuna?: { id: number; nombre: string } | null;
  estado?: string;
  titulo: string;
  tipo_vivienda?: string;
  precio?: number | string;
  cupos_totales?: number | string;
  mascota?: string;
  descripcion?: string;
  tipo?: PublicationKind;
};

export default function EditPublication() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id");
  return id && /^[1-9]\d{0,9}$/.test(id) ? <PublicationEditor key={id} id={id} /> : <main><PageHeader title="Editar publicación" description="Selecciona una publicación propia para continuar." /><Card><p role="alert">Selecciona una publicación válida.</p></Card></main>;
}

function PublicationEditor({ id }: { id: string }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const operation = useRef<string | null>(null);
  const [publication, setPublication] = useState<Publication | null>(null);
  const [error, setError] = useState<PublicationError | null>(null);
  const [preview, setPreview] = useState<FormData | null>(null);
  const [selection, setSelection] = useState(emptySelection);
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(Boolean(id));

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/web-api/publicaciones/${id}`, { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          if (!controller.signal.aborted) setError(publicationError(response.status, await response.json().catch(() => null)));
          return;
        }
        const data = await response.json();
        if (!controller.signal.aborted) {
          setPublication(data);
          setSelection({ retained: data.imagenes ?? [], files: [] });
          const form = new FormData();
          form.set("tipo", data.tipo ?? "Arrendador");
          for (const name of ["titulo", "precio", "descripcion", "cupos_totales"]) form.set(name, String(data[name] ?? ""));
          form.set("nombre_comuna", data.comuna?.nombre ?? "");
          setPreview(form);
        }
      }).catch(() => {
        if (!controller.signal.aborted) setError(publicationError(503, null));
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id]);

  const rules = publication?.reglas_arrendador ?? publication?.reglas ?? [];
  const rulesLocked = publication?.estado !== "Disponible";

  async function save() {
    if (!id || pending) return;

    const form = new FormData(formRef.current!);
    if (!publication?.tipo || !["Arrendador", "Compartida"].includes(publication.tipo)) { setError(publicationError(422, { mensaje: "No se pudo identificar el tipo de publicación." })); return; }
    form.set("tipo", publication.tipo);
    if (rulesLocked) form.delete("reglas_texto");
    else setPublicationRules(form, rules);

    const invalid = validatePublicationForm(form, true);
    if (invalid) { setError(publicationError(422, { mensaje: invalid })); return; }
    setPending(true);
    setError(null);

    try {
      const response = await fetch(`/web-api/publicaciones/${id}`, {
        method: "PUT",
        body: form,
        credentials: "same-origin",
        headers: { "X-Haycupo-CSRF": "1", "Idempotency-Key": operation.current ??= crypto.randomUUID() },
        signal: AbortSignal.timeout(25_000),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setError(publicationError(response.status, payload));
        return;
      }
      if (payload?.id_publicacion !== Number(id)) {
        setError(publicationError(503, null));
        return;
      }
      setPublication(payload);
      router.push("/mis-publicaciones");
    } catch {
      setError(publicationError(503, null));
    } finally {
      setPending(false);
    }
  }

  if (!id) {
    return <main><PageHeader title="Editar publicación" description="Selecciona una publicación de tu listado para continuar." />
      <Card><p role="alert">No se indicó una publicación para editar.</p></Card>
    </main>;
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("tipo", publication!.tipo ?? "Arrendador");
    if (rulesLocked) form.delete("reglas_texto"); else setPublicationRules(form, rules);
    const invalid = validatePublicationForm(form);
    if (invalid) { setError(publicationError(422, { mensaje: invalid })); return; }
    const commune = event.currentTarget.querySelector<HTMLSelectElement>("select[data-publication-commune]");
    form.set("nombre_comuna", commune?.selectedOptions[0]?.text ?? publication!.comuna?.nombre ?? "");
    if (!form.has("reglas_arrendador")) form.set("reglas_arrendador", JSON.stringify(rules));
    setPreview(form); setError(null); setStep(2); window.scrollTo({ top: 0, behavior: "smooth" });
  }
  const values: Record<string,string> = publication ? {
    titulo: publication.titulo, precio: boundedNumber(publication.precio ?? 0, 0, publicationPriceMax),
    cupos_totales: boundedNumber(publication.cupos_totales ?? 1, 1, publicationCapacityMax),
    tipo_vivienda: publication.tipo_vivienda ? publication.tipo_vivienda[0].toUpperCase() + publication.tipo_vivienda.slice(1).toLowerCase() : "Departamento",
    mascota: publication.mascota ?? "no", descripcion: publication.descripcion ?? "",
    id_region: String(publication.region?.id ?? publication.id_region ?? 9),
    id_comuna: String(publication.comuna?.id ?? publication.id_comuna ?? ""), reglas_texto: rules.join("\n"),
  } : {};
  return <main className={styles.wizard}>
    <header className={styles.header}><button type="button" aria-label="Volver" disabled={pending} onClick={() => step === 2 ? setStep(1) : router.push("/mis-publicaciones")}>‹</button><div><h1>{step === 1 ? "Editar publicación" : "Vista previa de los cambios"}</h1><p>Actualiza la información y revisa cómo se verá antes de guardar.</p></div></header>
    <ol className={styles.steps} aria-label="Pasos para editar">{["Información", "Revisar y guardar"].map((label,index) => <li key={label} className={step === index + 1 ? styles.currentStep : ""} aria-current={step === index + 1 ? "step" : undefined}><span>{index + 1}</span><strong>{label}</strong></li>)}</ol>
    {loading && <Card><p role="status">Cargando publicación…</p></Card>}
    {publication && <div className={styles.layout}>
      <div className={styles.mainColumn}>
        <form ref={formRef} hidden={step !== 1} className={styles.form} onSubmit={review} onChange={() => { operation.current = null; }} aria-busy={pending}>
          <fieldset disabled={pending}><legend>{publication.tipo === "Compartida" ? "Publicación compartida" : "Publicación de arriendo"}</legend><p className={styles.intro}>Tus datos y fotografías actuales están cargados. Puedes modificarlos aquí.</p>
            <PublicationInformationFields kind={publication.tipo ?? "Arrendador"} values={values} images={publication.imagenes} rulesLocked={rulesLocked} resetSubmission={() => { operation.current = null; }} setSelection={setSelection} />
          </fieldset>
          <div className={styles.formFooter}><Button variant="secondary" onClick={() => router.push("/mis-publicaciones")}>Cancelar</Button><Button type="submit">Continuar</Button></div>
        </form>
        {step === 2 && preview && <PublicationReview form={preview} selection={selection} author={publication.autor?.nombre ?? ""} state={publication.estado} />}
      </div>
      <aside className={styles.aside}><section className={styles.infoCard}><h2>Revisa tus cambios</h2><p>Editar mantiene el tipo de publicación. El precio permite hasta $10.000.000 y la capacidad, hasta 10 personas.</p><p>Las fotografías que conserves y las nuevas se guardarán juntas. Los cambios se aplican al confirmar.</p>{rulesLocked && <p>Las reglas se mantienen porque el arriendo ya está en curso.</p>}</section></aside>
    </div>}
    <PublicationErrorNotice error={error} />
    {step === 2 && <div className={styles.reviewFooter}><Button variant="secondary" disabled={pending} onClick={() => setStep(1)}>Volver a editar</Button><Button disabled={pending} onClick={() => void save()}>{pending ? "Guardando…" : "Guardar cambios"}</Button></div>}
    {pending && <p role="status">Enviando los cambios y las fotografías…</p>}
  </main>;
}
