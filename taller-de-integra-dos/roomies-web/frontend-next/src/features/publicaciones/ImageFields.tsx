"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import Icon from "@/components/ui/Icon";
import { publicImageURL, type PublicationImage } from "./contracts";
import type { ImageSelection } from "./PublicationPreview";
import { publicationImageLimit } from "./validation";
import styles from "./publicaciones.module.css";
import tiles from "./publication-wizard.module.css";
import { usePhotoPreviews } from "./use-photo-previews";
export type { PublicationImage } from "./contracts";

export default function ImageFields({ images = [], initialFiles, appearance, onRemoveFile, onSelectionChange }: {
  initialFiles?: File[]; appearance?: "tiles";
  images?: PublicationImage[]; onRemoveFile?: () => void; onSelectionChange?: (selection: ImageSelection) => void;
}) {
  const [retained, setRetained] = useState(images.map(item => item.id_imagen));
  const [files, setFiles] = useState<File[]>(initialFiles ?? []);
  const previews = usePhotoPreviews(files);
  const [selectionError, setSelectionError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  useEffect(() => {
    if (!initialFiles?.length || !input.current) return;
    const transfer = new DataTransfer();
    initialFiles.forEach(file => transfer.items.add(file));
    input.current.files = transfer.files;
  }, [initialFiles]);
  const kept = images.filter(item => retained.includes(item.id_imagen));
  const error = files.some(file => file.size > publicationImageLimit) ? "Cada imagen debe pesar como máximo 5000000 bytes." :
    files.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size === 0) ? "Selecciona archivos JPG, PNG o WebP no vacíos." : selectionError;
  function selectFiles(incoming: File[]) {
    const files = incoming.slice(0, 5 - kept.length);
    setSelectionError(incoming.length > files.length ? "Puedes subir hasta 5 fotos. Conservamos las primeras seleccionadas." : "");
    const transfer = new DataTransfer();
    files.forEach(file => transfer.items.add(file));
    if (input.current) input.current.files = transfer.files;
    setFiles(files);
    onSelectionChange?.({ retained: kept, files });
    onRemoveFile?.();
  }
  if (appearance === "tiles") return <div className={tiles.photoUpload}>
    <input name="imagenes_conservar" type="hidden" value={JSON.stringify(kept.map(item => item.id_imagen))} />
    <input ref={input} id={inputId} className={tiles.fileInput} aria-label="Subir fotos" name="imagenes" type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={event => selectFiles([...files, ...Array.from(event.target.files ?? [])])} />
    <div className={tiles.photoTiles}>
      {kept.map((image, index) => <div key={image.id_imagen} className={tiles.photoTile}>
        <Image src={publicImageURL(image.url)!} alt={`Foto guardada ${index + 1}`} width={220} height={140} unoptimized />
        {index === 0 && <span className={tiles.coverBadge}>Portada</span>}
        <button type="button" aria-label={`Quitar foto guardada ${index + 1}`} onClick={() => {
          const next = kept.filter(item => item.id_imagen !== image.id_imagen);
          setRetained(next.map(item => item.id_imagen));
          onSelectionChange?.({ retained: next, files }); onRemoveFile?.();
        }}>×</button>
        <small>Foto guardada {index + 1}</small>
      </div>)}
      {previews.map(({ file, url }, index) => <div key={url} className={tiles.photoTile}>
        <Image src={url} alt={`Foto seleccionada ${index + 1}`} width={220} height={140} unoptimized />
        {index === 0 && !kept.length && <span className={tiles.coverBadge}>Portada</span>}
        <button type="button" aria-label={`Quitar foto ${index + 1}`} onClick={() => selectFiles(previews.filter((_, position) => position !== index).map(item => item.file))}>×</button>
        <small>{file.name}</small>
      </div>)}
      {Array.from({ length: files.length + kept.length >= 5 ? 0 : Math.max(1, 3 - files.length - kept.length) }, (_, index) => <label className={tiles.uploadTile} htmlFor={inputId} key={index}><Icon name="file" size={27} /><strong>Subir foto</strong><small>JPG, PNG o WEBP<br />Máx. 5 MB</small></label>)}
    </div>
    <small>{kept.length + previews.length} de 5 fotos. La primera será la portada. Las fotos son opcionales.{images.length > 0 && " Las fotos retiradas se eliminan al guardar los cambios."}</small>
    {error && <p role="alert">{error}</p>}
  </div>;
  return <div className={styles.imageUpload}>
    <input name="imagenes_conservar" type="hidden" value={JSON.stringify(kept.map(item => item.id_imagen))} />
    <label>Fotografías (hasta 5 en total)
      <input ref={input} name="imagenes" type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={event => selectFiles([...files, ...Array.from(event.target.files ?? [])])} />
      <small>{kept.length + previews.length} de 5 imágenes. JPG, PNG o WebP; máximo 5000000 bytes por archivo.</small>
    </label>
    <div className={styles.imageGrid}>
      {images.map(image => <label key={image.id_imagen} className={styles.thumbnail}>
        {publicImageURL(image.url) && <Image src={image.url} alt="Imagen guardada" width={120} height={90} unoptimized />}
        {kept[0]?.id_imagen === image.id_imagen && <span className={styles.chip}>Portada</span>}
        <span><input type="checkbox" aria-label="Conservar imagen" checked={retained.includes(image.id_imagen)} onChange={event => {
          const ids = event.target.checked ? [...retained, image.id_imagen] : retained.filter(id => id !== image.id_imagen);
          setRetained(ids); onRemoveFile?.();
          onSelectionChange?.({ retained: images.filter(item => ids.includes(item.id_imagen)), files: previews.map(item => item.file) });
        }} /> Conservar imagen</span>
      </label>)}
      {previews.map(({ file, url }, index) => <div key={url} className={styles.thumbnail}>
        <Image src={url} alt={`Vista previa ${index + 1}`} width={120} height={90} unoptimized />
        {!kept.length && index === 0 && <span className={styles.chip}>Portada</span>}
        <small>{file.name} · {file.size} bytes</small>
        <button type="button" onClick={() => selectFiles(previews.filter((_, position) => position !== index).map(item => item.file))}>Quitar</button>
      </div>)}
    </div>
    <small>Quitar una foto guardada solo aplica al guardar los cambios. La primera conservada o nueva será la portada.</small>
    {error && <p role="alert">{error}</p>}
  </div>;
}
