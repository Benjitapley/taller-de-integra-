"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/Card";
import Icon from "@/components/ui/Icon";
import Button from "@/components/ui/Button";
import type { AdministrationPage } from "./contracts";
import styles from "./administration.module.css";

export default function AdministrationChannelCard() {
  const [data, setData] = useState<AdministrationPage | null>(null);
  const [attempt, retry] = useState(0), [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/web-api/administracion/avisos?limite=1", { cache: "no-store", credentials: "same-origin", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) })
      .then(async response => { if ([401,403].includes(response.status)) setData(null); if (!response.ok) throw new Error(); return response.json() as Promise<AdministrationPage>; })
      .then(value => { if (!controller.signal.aborted) { setData(value); setError(false); } })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") retry(value => value + 1); };
    const timer = window.setInterval(refresh, 30_000); window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  if (!data?.items.length) return error ? <Card className={styles.loadError}><p>No se pudieron consultar los avisos de Administración.</p><Button variant="secondary" onClick={() => retry(value => value + 1)}>Reintentar avisos</Button></Card> : null;
  return <div><Link href="/chat/administracion" className={styles.channelLink}><Card className={styles.channelCard}>
    <span className={styles.systemIcon}><Icon name="file" size={25} /></span>
    <div className={styles.channelCopy}><div className={styles.channelTitle}><h2>Administración de Roomies</h2>{data.no_leidos > 0 && <span className={styles.unread} aria-label={`${data.no_leidos} mensajes nuevos`}>{data.no_leidos} {data.no_leidos === 1 ? "nuevo" : "nuevos"}</span>}</div>
      <small>Canal del sistema · Solo avisos</small><p className={styles.preview}>{data.items[0].texto}</p></div><span className={styles.arrow} aria-hidden="true">›</span>
  </Card></Link>{error && <p role="status">No se pudo actualizar el canal. Se conserva el último aviso consultado.</p>}</div>;
}
