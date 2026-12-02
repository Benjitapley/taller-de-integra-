"use client";
import LocationFields from "./LocationFields";
import ImageFields, { type PublicationImage } from "./ImageFields";
import PublicationRules from "./PublicationRules";
import type { ImageSelection } from "./PublicationPreview";
import { clampNumericInput, publicationPriceMax, publicationCapacityMax, type PublicationKind } from "./publication-limits";
import styles from "./publication-wizard.module.css";
export default function PublicationInformationFields({ kind, values = {}, images = [], initialFiles, rulesLocked = false, resetSubmission, setSelection }: {
kind: PublicationKind; values?: Record<string,string>; images?: PublicationImage[]; initialFiles?: File[]; rulesLocked?: boolean;
resetSubmission: () => void; setSelection: (selection: ImageSelection) => void;
}) {
const shared = kind === "Compartida";
return (
            <div className={styles.fields}>
              <label>Título de publicación<input name="titulo" defaultValue={values.titulo ?? ""} required maxLength={200} placeholder="Ej. Habitación disponible en departamento compartido" /></label>
              <label>{shared ? "Precio mensual por persona (CLP)" : "Precio mensual (CLP)"}<input aria-label={shared ? "Precio mensual por persona (CLP)" : "Precio mensual (CLP)"} name="precio" defaultValue={values.precio ?? ""} type="number" min="0" max={publicationPriceMax} onInput={event => clampNumericInput(event.currentTarget, 0, publicationPriceMax)} step="1" required placeholder="Ej. 230000" /><small>Entre $0 y $10.000.000 CLP.</small></label>
              <LocationFields initialRegion={values.id_region ? Number(values.id_region) : undefined} initialCommune={values.id_comuna ? Number(values.id_comuna) : undefined} />
              <label>{shared ? "Personas que buscas" : "Capacidad total"}<input aria-label={shared ? "Personas que buscas" : "Capacidad total"} name="cupos_totales" defaultValue={values.cupos_totales ?? ""} type="number" min="1" max={publicationCapacityMax} onInput={event => clampNumericInput(event.currentTarget, 1, publicationCapacityMax)} step="1" required placeholder="Ej. 2" /><small>{shared ? "De 1 a 10 personas para compartir esta oportunidad." : "De 1 a 10 personas en total. Es la capacidad del espacio, no el número de habitaciones."}</small></label>
              <label>Tipo de vivienda<select aria-label="Tipo de vivienda" name="tipo_vivienda" defaultValue={values.tipo_vivienda || ""} required><option value="" disabled>Selecciona una opción</option><option value="Casa">Casa</option><option value="Departamento">Departamento</option><option value="Habitacion">Habitación</option></select></label>
              <label className={styles.fullField}>Descripción<textarea name="descripcion" defaultValue={values.descripcion ?? ""} rows={4} maxLength={5000} required placeholder={shared ? "Ej. Encontré un lugar en Avenida Santa María y busco dos personas para arrendarlo juntos…" : "Describe tu propiedad, sus características y las condiciones del arriendo…"} /></label>
              <label>¿Acepta mascotas?<select aria-label="¿Acepta mascotas?" name="mascota" defaultValue={values.mascota || "no"}><option value="no">No</option><option value="si">Sí</option></select></label>
              <details className={styles.fullField}><summary>Reglas de convivencia (opcional)</summary><PublicationRules locked={rulesLocked} rules={(values.reglas_texto || "").split("\n").filter(Boolean)} onRulesChange={resetSubmission} /></details>
              <div className={styles.fullField}><h3 className={styles.photosTitle}>Fotos</h3><p className={styles.photoHelp}>Agrega hasta 5 fotos del lugar. Las fotos claras ayudan a conocer mejor tu espacio.</p><ImageFields images={images} initialFiles={initialFiles} onRemoveFile={resetSubmission} onSelectionChange={setSelection} appearance="tiles" /></div>
            </div>
);
}
