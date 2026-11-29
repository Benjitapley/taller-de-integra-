import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import Card from "@/components/ui/Card";
import Icon from "@/components/ui/Icon";
import styles from "./ChatHubPage.module.css";

export default function ChatHubPage() {
  return <main className={styles.page}>
    <PageHeader title="Tus espacios de conversación" description="Elige si quieres conversar con tus contactos o con las personas de tu arriendo." />
    <section className={styles.cards} aria-label="Opciones de chat">
      <Link className={styles.cardLink} href="/mis-conexiones"><Card className={styles.card}>
        <span className={styles.icon}><Icon name="chat" size={25} /></span><div><h2>Contactos y solicitudes</h2><p>Administra las solicitudes que enviaste y recibiste.</p><small>Consulta su estado y tus conexiones aceptadas</small></div><span className={styles.arrow}>›</span>
      </Card></Link>
      <Link className={styles.cardLink} href="/mi-arriendo"><Card className={styles.card}>
        <span className={styles.icon}><Icon name="home" size={25} /></span><div><h2>Conversaciones del arriendo</h2><p>Habla con quienes comparten el lugar y revisa la convivencia.</p><small>Chat grupal, integrantes y tareas</small></div><span className={styles.arrow}>›</span>
      </Card></Link>
    </section>
    <Card className={styles.note}><strong>Contactos y convivencia son espacios distintos</strong><p>Las solicitudes para conocer a otros roomies se administran en Contactos. El chat grupal es para residentes del arriendo. Falta integrar el canal privado entre el residente y quien publicó el arriendo.</p></Card>
  </main>;
}
