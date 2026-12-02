"use client";

import Image from "next/image";
import { useState } from "react";
import styles from "./publication-gallery.module.css";

export default function PublicationGallery({ photos, label = "Fotografía de la publicación", thumbnails = true }: {
  photos: { url: string }[]; label?: string; thumbnails?: boolean;
}) {
  const [selected, setSelected] = useState(0);
  if (!photos.length) return null;
  const index = selected % photos.length;
  function next(direction: number) { setSelected(current => (current + direction + photos.length) % photos.length); }
  return <section className={styles.gallery} aria-label="Fotografías de la publicación">
    <div className={styles.hero}>
      <Image src={photos[index].url} alt={label} width={900} height={400} unoptimized />
      {photos.length > 1 && <><button type="button" className={styles.previous} aria-label="Foto anterior" onClick={() => next(-1)}>‹</button><button type="button" className={styles.next} aria-label="Foto siguiente" onClick={() => next(1)}>›</button></>}
      <span className={styles.counter} aria-live="polite">{index + 1} / {photos.length}</span>
    </div>
    {thumbnails && photos.length > 1 && <div className={styles.thumbnails}>
      {photos.map((photo, position) => <button type="button" key={photo.url} aria-label={`Ver fotografía ${position + 1}`} aria-pressed={index === position} onClick={() => setSelected(position)}><Image src={photo.url} alt="" width={130} height={90} unoptimized /></button>)}
    </div>}
  </section>;
}
