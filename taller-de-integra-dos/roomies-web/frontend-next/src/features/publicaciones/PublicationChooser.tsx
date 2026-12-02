"use client";

import { useState } from "react";
import PageHeader from "@/components/layout/PageHeader";
import PublicationForm from "./PublicationForm";
import PublicationTypeCard from "./PublicationTypeCard";
import type { PublicationKind } from "./publication-limits";
import styles from "./publicaciones.module.css";

export default function PublicationChooser() {
  const [kind, setKind] = useState<PublicationKind | null>(null);
  if (kind) return <PublicationForm key={kind} kind={kind} onBack={() => setKind(null)} />;
  return <>
    <PageHeader title="Publicar" description="Elige cómo quieres compartir una oportunidad con la comunidad." />
    <div className={styles.publishContent}>
      <div className={styles.typeGrid}>
        <PublicationTypeCard title="Compartir una oportunidad" description="Comparto información de un arriendo donde vivo o que encontré y busco compañeros para compartirlo." icon="search" onSelect={() => setKind("Compartida")} />
        <PublicationTypeCard title="Publicar un arriendo" description="Soy arrendador y quiero ofrecer mi propiedad o un espacio disponible." icon="home" onSelect={() => setKind("Arrendador")} />
      </div>
      <section className={styles.choiceInfo}><h2>Crea tu publicación en dos pasos</h2><p>Completa la información, agrega fotos y revisa la vista previa antes de publicar.</p></section>
    </div>
  </>;
}
