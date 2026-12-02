"use client";
import Link from "next/link";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import OwnerRentalView from "./OwnerRentalView";
import { useOwnedPublications } from "./useOwnedPublications";
import styles from "./recorrido.module.css";

export default function OwnedRentals() {
  const { items, status, retry } = useOwnedPublications();
  if (status === "loading") return <Card><p role="status">Buscando tus arriendos publicados…</p></Card>;
  if (status === "error") return <Card><p role="alert">No pudimos consultar tus publicaciones.</p><Button onClick={retry}>Reintentar</Button></Card>;
  const rentals = items.filter(item => item.tipo === "Arrendador" && Number.isSafeInteger(item.id_arriendo) && Number(item.id_arriendo) > 0);
  if (!rentals.length) return <Card><h2>Sin arriendo activo</h2><p>{items.some(item => item.tipo === "Arrendador") ? "Tu arriendo aparecerá aquí cuando incorpores al primer residente." : "Aún no formas parte de un arriendo."}</p><div className={styles.actions}><Link href="/mis-publicaciones">Ver mis publicaciones</Link><Link href="/mis-postulaciones">Ver mis postulaciones</Link></div></Card>;
  return <section className={styles.grid} aria-label="Tus arriendos publicados">{rentals.map(item =>
    <OwnerRentalView key={item.id_arriendo} rentalId={String(item.id_arriendo)} title={item.titulo} embedded />
  )}</section>;
}
