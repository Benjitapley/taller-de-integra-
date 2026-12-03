"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import Card from "@/components/ui/Card";
import ProfileAvatar from "@/features/perfil/ProfileAvatar";
import { ProfileInterests } from "@/features/perfil/ProfileLocation";
import PersonConnection from "./PersonConnection";
import styles from "@/features/perfil/perfil.module.css";

type Person = { nombre: string; edad: number | null; ocupacion: string | null; sobre_mi: string | null; breve_descripcion: string | null; genero: string | null; foto_perfil: string | null; id_region_interes: number | null; id_comuna_interes: number | null };
export default function PersonProfile({ id }: { id: string }) {
  return <PublicPerson key={id} id={id} />;
}
function PublicPerson({ id }: { id: string }) {
  const [person, setPerson] = useState<Person | null>(null);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/web-api/personas/${id}`, { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) })
      .then(async response => { if (!response.ok) throw new Error(); const data = await response.json(); if (!controller.signal.aborted) setPerson(data); })
      .catch(() => { if (!controller.signal.aborted) setError("No pudimos cargar este perfil. Intenta nuevamente."); });
    return () => controller.abort();
  }, [id, attempt]);
  return <main><PageHeader title="Perfil de roomie" description="Conoce a la persona y conecta para conversar." />
    <p><Link href="/inicio?vista=personas">‹ Volver a Personas</Link></p>
    {error ? <Card className={styles.state}><p role="alert">{error}</p><button onClick={() => { setError(""); retry(value => value + 1); }}>Reintentar</button></Card>
      : !person ? <Card className={styles.state}><p role="status">Cargando perfil…</p></Card>
      : <div className={styles.grid}>
        <Card className={styles.summary}><ProfileAvatar key={person.foto_perfil} src={person.foto_perfil} name={person.nombre} />
          <h2>{person.nombre}</h2><p className={styles.description}>{person.breve_descripcion || "Esta persona todavía no ha añadido una presentación breve."}</p>
          <PersonConnection key={id} userId={Number(id)} />
        </Card>
        <div className={styles.details}><Card className={styles.infoCard}><h2>Información personal</h2><dl className={styles.facts}>
          <div><dt>Edad</dt><dd>{person.edad !== null ? `${person.edad} años` : "Sin indicar"}</dd></div>
          <div><dt>Ocupación</dt><dd>{person.ocupacion || "Sin indicar"}</dd></div>
          <div><dt>Género</dt><dd>{person.genero?.replaceAll("_", " ") || "Sin indicar"}</dd></div>
          <ProfileInterests profile={person} />
        </dl></Card><Card className={styles.infoCard}><h2>Sobre mí</h2><p className={styles.about}>{person.sobre_mi || "Esta persona todavía no ha compartido su biografía."}</p></Card></div>
      </div>}
  </main>;
}
