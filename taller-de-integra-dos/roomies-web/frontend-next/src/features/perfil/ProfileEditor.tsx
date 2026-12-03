"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import type { Profile } from "./contracts";
import { contractPhotoLimit, contractTextLimits, isProfilePhoto, photoLimit, profileGenders, profileLimits, profileLocationFields, profileOccupations, validateProfile, validateProfileChanges } from "./validation";
import ProfileLocation from "./ProfileLocation";
import styles from "./perfil.module.css";

export default function ProfileEditor({ profile, onClose, onSaved, onPhotoSaved, onExpired }: {
  profile: Profile; onClose: () => void; onSaved: () => void; onPhotoSaved: (url: string) => void; onExpired: () => void;
}) {
  const canonical = profile.contrato_perfil === "v1";
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    return () => { if (preview) URL.revokeObjectURL(preview); };
  }, [preview]);
  useEffect(() => () => { document.getElementById("edit-profile")?.focus(); }, []);
  const savedProfile = useRef(profile);
  const dataSavedBefore = useRef(false);
  async function send(path: string, method: string, body: FormData | string) {
    const response = await fetch(path, {
      method, body, credentials: "same-origin",
      headers: { "X-Haycupo-CSRF": "1", ...(typeof body === "string" ? { "Content-Type": "application/json" } : {}) },
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 401) { onExpired(); throw new Error("Tu sesión expiró."); }
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error(result?.detail || "No se confirmó el guardado. Intenta nuevamente.");
    if (path.endsWith("/foto")) {
      if (typeof result?.foto_perfil !== "string" || !result.foto_perfil) throw new Error("No se confirmó la fotografía.");
      onPhotoSaved(result.foto_perfil);
    } else if (result?.success !== true) throw new Error("No se confirmó el guardado de los datos.");
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const data = new FormData(event.currentTarget);
    if (!canonical) data.set("ciudad", profile.ciudad ?? "");
    const file = photoInput.current?.files?.[0];
    const changes: Record<string, unknown> = {};
    if (canonical) {
      for (const key of ["ocupacion", "genero", ...Object.keys(contractTextLimits)] as const) {
        const raw = data.get(key);
        if (typeof raw !== "string") continue;
        const value = raw.trim() || null;
        if (value !== (savedProfile.current[key as keyof Profile] ?? null)) changes[key] = value;
      }
      for (const key of profileLocationFields) {
        const raw = data.get(key);
        if (typeof raw !== "string") continue;
        const value = raw === "" ? null : Number(raw);
        if (key === "id_comuna_interes" && value === null && savedProfile.current.id_region_interes !== 9) continue;
        if (value !== (savedProfile.current[key] ?? null)) changes[key] = value;
      }
      if (Object.hasOwn(changes, "id_region_interes") && !Object.hasOwn(changes, "id_comuna_interes")) changes.id_comuna_interes = null;
    }
    const problem = canonical
      ? Object.keys(changes).length ? validateProfileChanges(changes) : null
      : validateProfile(data);
    if (problem) { setMessage(problem); return; }
    if (file && !isProfilePhoto(file, canonical ? contractPhotoLimit : photoLimit)) {
      setMessage("Selecciona una fotografía JPG, PNG o WEBP de hasta 5 MB."); return;
    }
    if (canonical && !Object.keys(changes).length && !file) { setMessage("No hay cambios para guardar."); return; }
    busy.current = true; setPending(true); setMessage("");
    let dataSaved = false;
    try {
      if (!canonical) await send("/web-api/perfil", "PUT", data);
      else {
        const serialized = JSON.stringify(changes);
        if (Object.keys(changes).length) {
          await send("/web-api/perfil", "PATCH", serialized);
          savedProfile.current = { ...savedProfile.current, ...changes };
          dataSavedBefore.current = true;
        }
        dataSaved = dataSavedBefore.current;
        if (file) {
          const photo = new FormData(); photo.set("foto", file);
          await send("/web-api/perfil/foto", "PUT", photo);
        }
      }
      onSaved();
    } catch (failure) {
      setMessage(`${dataSaved ? "Tus datos se guardaron, pero falta confirmar la foto. " : ""}${failure instanceof Error ? failure.message : "No se confirmó el guardado."} Tus cambios siguen en el formulario.`);
    } finally { busy.current = false; setPending(false); }
  }
  return <Modal open surfaceClassName={styles.editorSurface} title="Editar perfil" onClose={() => { if (!pending) onClose(); }}>
    <form onSubmit={save} noValidate aria-label="Editar tu perfil" aria-busy={pending}>
      <p>Actualiza tu información. Los campos de texto pueden quedar vacíos.</p>
      <fieldset className={styles.editFields} disabled={pending}>
        <legend className={styles.legend}>Datos del perfil</legend>
        <div className={styles.editField}><label htmlFor="profile-age">Edad</label>
        <input id="profile-age" name={canonical ? undefined : "edad"} type="number" min="0" max="120" step="1" readOnly defaultValue={profile.edad ?? ""} />
        <small>La edad se calcula con tu fecha de nacimiento.</small></div>
        {canonical && ([["ocupacion", "Ocupación", profileOccupations], ["genero", "Género", profileGenders]] as const).map(([name, label, options]) => <div key={name} className={styles.editField}>
          <label htmlFor={`profile-${name}`}>{label}</label>
          <select id={`profile-${name}`} name={name} defaultValue={profile[name] ?? ""}>
            <option value="">Sin indicar</option>
            {profile[name] && !(options as readonly string[]).includes(profile[name]) && <option>{profile[name]}</option>}
            {options.map((option) => <option key={option} value={option}>{option.replaceAll("_", " ")}</option>)}
          </select>
        </div>)}
        {([["ocupacion", "Ocupación"], ["ciudad", "Ciudad"], ["breve_descripcion", "Descripción breve"], ["sobre_mi", "Sobre mí (biografía)"]] as const)
          .filter(([name]) => name !== "ciudad" && (!canonical || name !== "ocupacion")).map(([name, label]) => {
          const limit = canonical && name !== "ocupacion" ? contractTextLimits[name] : profileLimits[name];
          return <div key={name} className={`${styles.editField} ${name === "sobre_mi" || name === "breve_descripcion" ? styles.fullWidth : ""}`}>
          <label htmlFor={`profile-${name}`}>{label}</label>
          {name === "sobre_mi" ? <textarea id={`profile-${name}`} name={name} rows={5} maxLength={limit} defaultValue={profile[name] ?? ""} />
            : <input id={`profile-${name}`} name={name} maxLength={limit} defaultValue={profile[name] ?? ""} />}
          <small>Máximo {limit} caracteres.</small>
        </div>; })}
        {canonical && <ProfileLocation profile={profile} />}
        <div className={`${styles.editField} ${styles.fullWidth} ${styles.photoField}`}><label htmlFor="profile-photo">Fotografía</label>
        <input ref={photoInput} id="profile-photo" name={canonical ? undefined : "foto"} type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="photo-help" onChange={(e) => {
          const file = e.target.files?.[0];

          if (file && !isProfilePhoto(file, canonical ? contractPhotoLimit : photoLimit)) {
            e.target.value = "";
            setPreview(null);
            setMessage("Usa una fotografía JPG, PNG o WEBP de hasta 5 MB.");
            return;
          }
          setPreview(file ? URL.createObjectURL(file) : null); setMessage("");
        }} />
        <small id="photo-help">{canonical ? "JPG, PNG o WEBP. Hasta 5 MB. La foto se sube junto con tus datos al pulsar Guardar cambios." : "JPG, PNG o WEBP. Hasta 5 MB y 20 megapíxeles. Sin seleccionar archivo se conserva la foto actual."}</small>
        {(preview || profile.foto_perfil) && <Image className={styles.preview} src={preview || profile.foto_perfil!} alt="Vista previa de fotografía" width={112} height={112} unoptimized referrerPolicy="no-referrer" onError={() => setMessage("No se pudo mostrar la fotografía. Selecciona una imagen válida.")} />}
        {canonical && preview && <div className={styles.actions}>
          <Button variant="secondary" onClick={() => {
            if (photoInput.current) photoInput.current.value = "";
            setPreview(null);
            setMessage("");
          }}>Quitar selección</Button>
        </div>}
        </div><div className={`${styles.actions} ${styles.fullWidth}`}><Button type="submit">{pending ? "Guardando…" : "Guardar cambios"}</Button><Button variant="secondary" onClick={onClose}>Cancelar</Button></div>
      </fieldset>
      {pending && <p role="status">Guardando tu perfil…</p>}
      {message && <p role="alert">{message}</p>}
    </form>
  </Modal>;
}
