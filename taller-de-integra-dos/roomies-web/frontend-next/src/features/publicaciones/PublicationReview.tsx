"use client";

import Icon from "@/components/ui/Icon";
import PublicationGallery from "./PublicationGallery";
import { usePhotoPreviews } from "./use-photo-previews";
import type { ImageSelection } from "./PublicationPreview";
import styles from "./publication-wizard.module.css";

export default function PublicationReview({ form, selection, author, state = "Disponible" }: { form: FormData; selection: ImageSelection; author: string; state?: string }) {
  const previews = usePhotoPreviews(selection.files);
  const photos = [...selection.retained.map(photo => ({ url: photo.url })), ...previews];
  const shared = form.get("tipo") === "Compartida";
  const rules: string[] = JSON.parse(String(form.get("reglas_arrendador") || "[]"));
  return <article className={styles.reviewCard} aria-label="Vista previa del aviso">
    <div className={styles.gallery}>
      {photos.length ? <PublicationGallery photos={photos} label="Fotografía de la vista previa" /> : <div className={styles.emptyPhoto}><Icon name="home" size={45} /><span>{selection.files.length ? "Preparando fotografías…" : "Publicación sin fotografías"}</span></div>}
    </div>
    <div className={styles.reviewBody}>
      <div className={styles.badges}><span><Icon name={shared ? "search" : "home"} size={16} /> {shared ? "Aviso para compartir arriendo" : "Arriendo del propietario"}</span><span className={styles.available}>{state}</span></div>
      <h2>{String(form.get("titulo"))}</h2>
      <strong className={styles.price}>${new Intl.NumberFormat("es-CL").format(Number(form.get("precio")))} CLP <small>{shared ? "/ persona al mes" : "/ mes"}</small></strong>
      <div className={styles.locationSummary}><span><Icon name="user" size={18} /> {shared ? "Personas que buscas" : "Capacidad total"}: {String(form.get("cupos_totales"))}</span><span><Icon name="home" size={18} /> {String(form.get("nombre_comuna"))}<small>La Araucanía</small></span></div>
      <h3>Descripción</h3><p className={styles.description}>{String(form.get("descripcion"))}</p>
      <div className={styles.features}><span>{String(form.get("tipo_vivienda")) === "Habitacion" ? "Habitación" : String(form.get("tipo_vivienda"))}</span><span>{form.get("mascota") === "si" ? "Se aceptan mascotas" : "No se aceptan mascotas"}</span></div>
      {!!rules.length && <><h3>Reglas de convivencia</h3><ul className={styles.rules}>{rules.map((rule, index) => <li key={index}>{rule}</li>)}</ul></>}
      <div className={styles.author}><h3>Publicado por</h3><div><span className={styles.avatar}>{author.trim().charAt(0).toUpperCase() || "?"}</span><p><strong>{author || "Tu cuenta"}</strong><small>{shared ? "Busca con quién compartir" : "Arrendador"}</small></p></div></div>
    </div>
  </article>;
}
