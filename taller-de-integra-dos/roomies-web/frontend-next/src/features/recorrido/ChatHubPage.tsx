"use client";
import Link from "next/link";
import AdministrationChannelCard from "@/features/administracion/AdministrationChannelCard";
import { useOwnedPublications } from "./useOwnedPublications";
import PageHeader from "@/components/layout/PageHeader";
import Card from "@/components/ui/Card";
import Icon from "@/components/ui/Icon";
import styles from "./ChatHubPage.module.css";

export default function ChatHubPage() {
  const owned = useOwnedPublications();
  const receivesApplications = owned.items.some(item => item.tipo === "Arrendador");
  return <main className={styles.page}>
    <PageHeader title="Chat" description="Conecta con personas y encuentra el espacio de tu arriendo." />
    <AdministrationChannelCard />
    <section className={styles.cards} aria-label="Opciones de chat">
      <Link className={styles.cardLink} href="/mis-conexiones"><Card className={styles.card}>
        <span className={styles.icon}><Icon name="user" size={25} /></span><div><h2>Contactos</h2><p>Conexiones para conocer personas y compartir información.</p><small>Solicitudes de contacto enviadas y recibidas</small></div><span className={styles.arrow}>›</span>
      </Card></Link>
      {receivesApplications && <Link className={styles.cardLink} href="/mis-publicaciones"><Card className={styles.card}><span className={styles.icon}><Icon name="file" size={25} /></span><div><h2>Solicitudes recibidas</h2><p>Revisa los motivos y decide quién ingresa a tu arriendo.</p><small>Abre tu aviso y elige Revisar solicitudes</small></div><span className={styles.arrow}>›</span></Card></Link>}
      <Link className={styles.cardLink} href="/mi-arriendo"><Card className={styles.card}>
        <span className={styles.icon}><Icon name="home" size={25} /></span><div><h2>Mi arriendo</h2><p>Tu hogar, sus integrantes y la organización de la convivencia.</p><small>Residentes: chat y tareas · Propietario: gestión de integrantes</small></div><span className={styles.arrow}>›</span>
      </Card></Link>
    </section>
    <Card className={styles.note}><strong>Cada solicitud tiene su lugar</strong><p>Contactar a alguien y postular a su arriendo son acciones distintas. El chat del arriendo es para residentes aceptados; el propietario administra las solicitudes y no ocupa un cupo.</p></Card>
  </main>;
}
