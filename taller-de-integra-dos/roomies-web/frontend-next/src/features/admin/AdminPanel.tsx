"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import type { AdminData } from "./contracts";
import { reportDate, reportTarget, type ReportSummary } from "./reportes";
import styles from "./admin.module.css";

export default function AdminPanel({ showReports = false }: { showReports?: boolean }) {
  const [page, setPage] = useState(1), [attempt, retry] = useState(0);
  const [data, setData] = useState<AdminData | null>(null);
  const [status, setStatus] = useState(0);
  const [reports, setReports] = useState<ReportSummary | null>(null);
  const [reportError, setReportError] = useState(false);
  function load(target = page) {
    setData(null); setStatus(0); setPage(target); retry(v => v + 1);
  }
  useEffect(() => {
    const abort = new AbortController();
    void fetch(`/web-api/admin?pagina=${page}`, { cache: "no-store", credentials: "same-origin", signal: abort.signal })
      .then(async response => {
        const body = response.ok ? await response.json() as AdminData : null;
        if (!abort.signal.aborted) { setData(body); setStatus(response.status); }
      }).catch(() => { if (!abort.signal.aborted) setStatus(503); });
    if (showReports) void fetch("/web-api/admin/reportes/resumen", { cache: "no-store", credentials: "same-origin", signal: abort.signal })
      .then(async response => { if (!response.ok) throw new Error(); return response.json() as Promise<ReportSummary>; })
      .then(value => { if (!abort.signal.aborted) { setReports(value); setReportError(false); } })
      .catch(() => { if (!abort.signal.aborted) setReportError(true); });
    return () => abort.abort();
  }, [page, attempt, showReports]);
  return <section className={styles.panel}>
    <header><h1>Panel administrativo</h1><p>Revisa los casos pendientes y gestiona la convivencia de la comunidad.</p></header>
    {!status && <p role="status" aria-busy="true">Cargando panel…</p>}
    {status === 401 && <Card className={styles.contentCard}><p role="alert">Tu sesión ha expirado.</p><Link href="/">Iniciar sesión</Link></Card>}
    {status === 403 && <Card className={styles.contentCard}><p role="alert">Tu cuenta no tiene acceso administrativo.</p><Link href="/inicio">Volver al inicio</Link></Card>}
    {status >= 400 && ![401, 403].includes(status) && <Card className={styles.contentCard}><p role="alert">No se pudo consultar el panel. Intenta nuevamente más tarde.</p><Button onClick={() => load()}>Reintentar</Button></Card>}
    {data && <>
      {showReports && <section className={styles.panel} aria-label="Moderación">
        <div className={styles.contextHeading}><h2>Reportes de la comunidad</h2><Link className={styles.primaryLink} href="/admin/reportes">Revisar reportes</Link></div>
        {reportError && <p role="alert">No se pudo actualizar el resumen de reportes. Puedes abrir la bandeja o actualizar el panel.</p>}
        {reports && <><dl className={styles.stats}>
          <Card className={styles.contentCard}><dt>Pendientes</dt><dd>{reports.estados.Pendiente}</dd></Card>
          <Card className={styles.contentCard}><dt>En revisión</dt><dd>{reports.estados.En_Revision}</dd></Card>
          <Card className={styles.contentCard}><dt>Cerrados</dt><dd>{reports.estados.Resuelto + reports.estados.Descartado}</dd><small>{reports.estados.Resuelto} resueltos · {reports.estados.Descartado} descartados</small></Card>
        </dl><Card className={styles.contentCard}><h3>Pendientes más antiguos</h3>{reports.pendientes_antiguos.length ? <ul className={styles.pendingList}>{reports.pendientes_antiguos.map(report => <li key={report.id_reporte}><div><Link href={`/admin/reportes/${report.id_reporte}`}>{reportTarget(report)}</Link><small className={styles.meta}>#{report.id_reporte} · {report.categoria} · {reportDate(report.fecha)}</small></div><Link href={`/admin/reportes/${report.id_reporte}`}>Revisar</Link></li>)}</ul> : <p>No hay reportes pendientes.</p>}</Card></>}
      </section>}
      <h2>Actividad de la plataforma</h2>
      <dl className={styles.stats}>{Object.entries(data.resumen).map(([label, value]) => <Card className={styles.contentCard} key={label}><dt>{label}</dt><dd>{value}</dd></Card>)}</dl>
      <details><summary>Consultar publicaciones existentes</summary><div className={styles.panel}><h2>Publicaciones existentes</h2>
      <Button variant="secondary" onClick={() => load()}>Actualizar panel</Button>
      {data.items.length === 0 ? <p role="status">No hay publicaciones en esta página.</p> : <div className={styles.table}><table><caption>Publicaciones · página {page}</caption><thead><tr>{["ID", "Título", "Precio", "Ubicación", "Estado del aviso", "Visibilidad", "Cupos totales"].map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead><tbody>{data.items.map(item => <tr key={item.id}><td>{item.id}</td><th scope="row">{item.titulo || "Sin título"}</th><td>{item.precio === null ? "Sin precio" : new Intl.NumberFormat("es-CL").format(item.precio)}</td><td>{item.ubicacion || "Sin ubicación"}</td><td>{item.estado || "Sin estado"}</td><td><span className={styles.badge} data-state={item.oculta_por_moderacion ? "Descartado" : "Resuelto"}>{item.oculta_por_moderacion === true ? "Oculta por administración" : item.oculta_por_moderacion === false ? "Sin restricción de moderación" : "Por confirmar"}</span></td><td>{item.cupos_totales ?? "Sin información"}</td></tr>)}</tbody></table></div>}
      <nav aria-label="Páginas de publicaciones" className={styles.pages}><Button disabled={page === 1} onClick={() => load(page - 1)}>Anterior</Button><span>Página {page}</span><Button disabled={!data.hay_mas || page >= 100000} onClick={() => load(page + 1)}>Siguiente</Button></nav></div></details>
    </>}
  </section>;
}
