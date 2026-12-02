"use client";

import { useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Image from "next/image";
import Icon from "@/components/ui/Icon";
import { publicImageURL } from "./contracts";
import styles from "./my-publications.module.css";

import { publicationError, type PublicationError } from "./validation";
import PublicationErrorNotice from "./PublicationErrorNotice";
import { type Publication } from "./contracts";
import { useCursorList } from "../lists/useCursorList";
import ListProgress from "../lists/ListProgress";
const publicationId = (item: Publication) => item.id_publicacion;

const formatPrice = (value: number | string | undefined) => new Intl.NumberFormat("es-CL", {
  style: "currency",
  currency: "CLP",
  maximumFractionDigits: 0,
}).format(Number(value ?? 0));

// Physical deletion is gated pending contract and data-retention approval.
const physicalDeletionEnabled = false;

export default function MyPublications() {
  const [status, setStatus] = useState("");
  const [closing, setClosing] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const query = new URLSearchParams({ limite: "20", ...(status ? { estado: status } : {}) });
  const list = useCursorList<Publication>("/web-api/mis-publicaciones?" + query, publicationId);
  const { items, setItems, loading } = list;
  const [error, setError] = useState<PublicationError | null>(null);

  async function close(id: number) {
    if (closing !== null || !window.confirm("¿Cerrar este aviso? Se cancelarán las postulaciones pendientes y se conservarán sus imágenes e integrantes.")) return;
    setError(null);
    setClosing(id);
    try {
      const response = await fetch(`/web-api/publicaciones/${id}/cerrar`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "X-Haycupo-CSRF": "1" },
        signal: AbortSignal.timeout(15_000),
      });

      const saved = await response.json().catch(() => null);
      if (!response.ok || saved?.id_publicacion !== id || saved.estado !== "Cerrada") {
        setError(publicationError(response.ok ? 503 : response.status, saved));
        return;
      }

      setItems(current => status && status !== saved.estado
        ? current.filter(item => item.id_publicacion !== id)
        : current.map(item => item.id_publicacion === id ? { ...item, ...saved } : item));
    } catch {
      setError(publicationError(503, null));
    } finally {
      setClosing(null);
    }
  }

  async function remove(id: number) {
    if (closing !== null || deleting !== null || !window.confirm("¿Eliminar esta publicación? Solo se puede eliminar si todavía no tiene postulaciones ni integrantes.")) return;
    setError(null);
    setDeleting(id);
    try {
      const response = await fetch(`/web-api/publicaciones/${id}`, {
        method: "DELETE", credentials: "same-origin",
        headers: { "X-Haycupo-CSRF": "1" }, signal: AbortSignal.timeout(15_000),
      });
      const saved = await response.json().catch(() => null);
      if (!response.ok || saved?.id_publicacion !== id) {
        setError(publicationError(response.ok ? 503 : response.status, saved));
        return;
      }
      setItems(current => current.filter(item => item.id_publicacion !== id));
    } catch {
      setError(publicationError(503, null));
    } finally {
      setDeleting(null);
    }
  }

  return <main>
    <PageHeader title="Mis publicaciones" description="Tus espacios y avisos, en un solo lugar. Revisa solicitudes y administra lo que compartes." />
    <div className={styles.toolbar}>
      <label>Estado
        <select value={status} disabled={closing !== null || deleting !== null} onChange={event => { setError(null); setStatus(event.target.value); }}>
          <option value="">Todos los estados</option>
          <option value="Disponible">Disponible</option>
          <option value="Activa">Activa</option>
          <option value="Cerrada">Cerrada</option>
        </select>
      </label>
      <Link href="/publicar" className={styles.createButton}><Icon name="plus" size={18} />Crear publicación</Link>
    </div>

    {error && <Card><PublicationErrorNotice error={error} /><Button disabled={loading} onClick={() => { setError(null); void list.load(); }}>Actualizar listado</Button></Card>}
    {list.loaded && !loading && !list.error && items.length === 0 ? <Card><p>{status ? "No tienes publicaciones en este estado." : "Aún no tienes publicaciones creadas."}</p>{!status && <Link href="/publicar">Crear la primera</Link>}</Card> : null}

    {items.length > 0 ? <div className={styles.grid}>
      {items.map(item => {
        const shared = item.tipo === "Compartida";
        const cover = publicImageURL(item.imagenes?.[0]?.url);
        return <article className={styles.item} key={item.id_publicacion}>
          <Link href={`/publicaciones/${item.id_publicacion}`} className={styles.cover} aria-label={`Ver detalle: ${item.titulo}`}>
            {cover ? <Image className={styles.image} src={cover} width={560} height={220} alt="" unoptimized /> : <div className={styles.imagePlaceholder}><Icon name={shared ? "search" : "home"} size={40} /><span>{shared ? "Un lugar para compartir" : "Tu próximo hogar"}</span></div>}
            <span className={`${styles.status} ${item.estado === "Cerrada" ? styles.closed : item.estado === "Activa" ? styles.active : ""}`}>{item.estado || "Disponible"}</span>
          </Link>
          <div className={styles.content}>
            <span className={`${styles.kind} ${shared ? styles.shared : ""}`}>{shared ? "Busco roomies" : "Arriendo del propietario"}</span>
            <h2><Link href={`/publicaciones/${item.id_publicacion}`}>{item.titulo}</Link></h2>
            <p className={styles.location}><Icon name="home" size={15} />{[item.comuna?.nombre, item.region?.nombre].filter(Boolean).join(", ") || item.ubicacion || "Sin ubicación"}</p>
            <strong className={styles.price}>{formatPrice(item.precio)} <small>{shared ? "/ persona al mes" : "/ mes"}</small></strong>
            <p className={styles.meta}>{shared ? `Aviso para compartir arriendo · Busca ${item.cupos_totales ?? "—"} personas` : `${item.cupos_disponibles ?? "Por confirmar"} cupos disponibles · ${item.cupos_totales ?? "—"} personas de capacidad`}</p>
            {item.oculta_por_moderacion && <div className={styles.moderationNotice}><strong>Publicación oculta por administración</strong><p>No aparece en Inicio ni en las búsquedas. Puedes editarla, pero solo la administración puede volver a mostrarla.</p></div>}
            <div className={styles.actions}>
              <Link className={shared ? styles.primaryAction : styles.secondaryAction} href={`/publicaciones/${item.id_publicacion}`}>Ver detalle</Link>
              {!shared && <Link className={styles.primaryAction} href={`/postulantes/${item.id_publicacion}`}>Revisar solicitudes</Link>}
              {item.id_arriendo && <Link className={styles.secondaryAction} href={`/mi-arriendo/${item.id_arriendo}`}>Ver integrantes</Link>}
            </div>
          </div>
          <footer className={styles.footer}><Link href={`/editar-publicacion?id=${item.id_publicacion}`} className={styles.editLink}><Icon name="file" size={16} />Editar publicación</Link>
            <details className={styles.more}><summary>Más opciones</summary><div><Button variant="secondary" disabled={item.estado === "Cerrada" || closing !== null || deleting !== null} onClick={() => void close(item.id_publicacion)}>{closing === item.id_publicacion ? "Cerrando…" : "Cerrar publicación"}</Button>{physicalDeletionEnabled && <Button variant="secondary" disabled={closing !== null || deleting !== null} onClick={() => void remove(item.id_publicacion)}>{deleting === item.id_publicacion ? "Eliminando…" : "Eliminar publicación"}</Button>}</div></details>
          </footer>
        </article>;
      })}
    </div> : null}
    <ListProgress {...list} count={items.length} retry={() => void list.retryLoad()} more={() => void list.load(list.cursor)} />
  </main>;
}
