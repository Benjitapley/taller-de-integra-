"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import ReportAccessState from "./ReportAccessState";
import { reportDate, reportTarget, statusLabels, transitions, typeLabels, type AdminReportDetail, type AdminReportPage } from "./reportes";
import { reportCategories } from "../reportes/contracts";
import styles from "./admin.module.css";

class RequestFailure extends Error {
  constructor(public status: number, message: string) { super(message); }
}
async function readResponse<T>(response: Response): Promise<T> {
  const value = await response.json().catch(() => null);
  if (!response.ok || !value) throw new RequestFailure(response.ok ? 503 : response.status || 503,
    typeof value?.detail === "string" ? value.detail : "No se pudo completar la solicitud. Intenta nuevamente.");
  return value;
}
const failure = (value: unknown) => value instanceof RequestFailure ? value : new RequestFailure(503, "No se pudo confirmar la operación. Actualiza antes de volver a intentar.");

export function ReportQueue({ initialPage, initialError }: { initialPage?: AdminReportPage; initialError?: number }) {
  const [filters, setFilters] = useState("orden=antiguos");
  const [target, setTarget] = useState<{ cursor: string | null; index: number; attempt: number }>({ cursor: null, index: 0, attempt: 0 });
  const [result, setResult] = useState<{ page: AdminReportPage; index: number } | null>(initialPage ? { page: initialPage, index: 0 } : null);
  const [error, setError] = useState<RequestFailure | null>(initialError ? new RequestFailure(initialError, "No se pudo cargar la bandeja. Intenta nuevamente.") : null);
  const [loading, setLoading] = useState(!initialPage && !initialError);
  const busy = useRef(false);
  const cursors = useRef<(string | null)[]>([null]);

  useEffect(() => {
    if (target.attempt === 0 && (initialPage || initialError)) return;
    const controller = new AbortController();
    const query = new URLSearchParams(filters);
    if (target.cursor) query.set("cursor", target.cursor);
    void fetch("/web-api/admin/reportes" + (query.size ? "?" + query : ""), {
      cache: "no-store", credentials: "same-origin", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
    }).then(readResponse<AdminReportPage>).then(page => {
      if (controller.signal.aborted) return;
      cursors.current = [...cursors.current.slice(0, target.index), target.cursor];
      setResult({ page, index: target.index });
      setError(null);
    }).catch(value => {
      if (controller.signal.aborted) return;
      const problem = failure(value);
      if ([401, 403].includes(problem.status)) setResult(null);
      setError(problem);
    }).finally(() => {
      if (!controller.signal.aborted) { busy.current = false; setLoading(false); }
    });
    return () => controller.abort();
  }, [filters, target, initialPage, initialError]);

  function load(cursor: string | null, index: number, nextFilters = filters) {
    if (busy.current) return;
    busy.current = true;
    setLoading(true); setError(null);
    if (nextFilters !== filters) { setResult(null); cursors.current = [null]; }
    setFilters(nextFilters);
    setTarget(previous => ({ cursor, index, attempt: previous.attempt + 1 }));
  }
  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams(), form = new FormData(event.currentTarget);
    for (const key of ["estado", "tipo", "categoria", "consulta", "orden"]) {
      const value = form.get(key);
      if (typeof value === "string" && value) query.set(key, value);
    }
    load(null, 0, query.toString());
  }
  if (error && [401, 403].includes(error.status)) return <ReportAccessState status={error.status} />;
  const page = result?.page;
  return <section className={styles.panel}>
    <Link href="/admin">Volver al panel administrativo</Link><h1>Revisión de reportes</h1>
    <p>Revisa los antecedentes, aplica una medida cuando corresponda y registra tu decisión. Los reportes son confidenciales para el equipo administrador.</p>
    <form onSubmit={applyFilters}><fieldset disabled={loading} className={styles.reportFilters}>
      <legend className={styles.srOnly}>Filtrar reportes</legend>
      <label>Estado<select name="estado"><option value="">Todos</option>{Object.entries(statusLabels).map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label>
      <label>Tipo<select name="tipo"><option value="">Todos los reportes</option><option value="Publicacion">Publicación</option></select></label>
      <label>Buscar<input name="consulta" maxLength={200} placeholder="Número, nombre, título o descripción" /></label>
      <label>Categoría<select name="categoria"><option value="">Todas</option>{reportCategories.map(category => <option key={category}>{category}</option>)}</select></label>
      <label>Orden<select name="orden" defaultValue="antiguos"><option value="antiguos">Más antiguos primero</option><option value="recientes">Más recientes primero</option></select></label>
      <Button type="submit">Aplicar filtros</Button>
      <Button variant="secondary" onClick={() => load(null, 0)}>Actualizar bandeja</Button>
    </fieldset></form>
    {loading && <p role="status">Cargando reportes…</p>}
    {error && <Card className={styles.contentCard}><p role="alert">{error.message}{page ? " Se conserva la página anterior." : ""}</p>
      <Button variant="secondary" onClick={() => load(target.cursor, target.index)}>Reintentar</Button></Card>}
    {page && (page.items.length === 0 ? <p role="status">{result.index === 0 ? "No hay reportes para estos filtros." : "Llegaste al final de la lista."}</p> : <div className={styles.table}>
      <table><caption>Bandeja de reportes · página {result.index + 1}</caption>
        <thead><tr><th scope="col">Reporte</th><th scope="col">Contenido reportado</th><th scope="col">Denunciante</th><th scope="col">Categoría</th><th scope="col">Estado</th><th scope="col">Fecha</th></tr></thead>
        <tbody>{page.items.map(report => <tr key={report.id_reporte}><th scope="row"><Link href={`/admin/reportes/${report.id_reporte}`}>#{report.id_reporte}</Link></th>
          <td>{reportTarget(report)}<small className={styles.meta}>{typeLabels[report.tipo]}</small></td><td>{report.nombre_denunciante || `Usuario #${report.id_denunciante}`}</td><td>{report.categoria}</td><td><span className={styles.badge} data-state={report.estado}>{statusLabels[report.estado]}</span></td><td><time dateTime={report.fecha}>{reportDate(report.fecha)}</time></td></tr>)}</tbody>
      </table></div>)}
    {result && <nav className={styles.pages} aria-label="Páginas de reportes">
      <Button variant="secondary" disabled={loading || result.index === 0} onClick={() => load(cursors.current[result.index - 1], result.index - 1)}>Anterior</Button>
      <span>Página {result.index + 1}</span>
      <Button variant="secondary" disabled={loading || !page?.siguiente_cursor} onClick={() => load(page!.siguiente_cursor, result.index + 1)}>Siguiente página</Button>
    </nav>}
  </section>;
}

export function ReportDetail({ id, initialReport, initialError }: { id: string; initialReport?: AdminReportDetail; initialError?: number }) {
  const [report, setReport] = useState<AdminReportDetail | null>(initialReport ?? null);
  const [revision, setRevision] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<RequestFailure | null>(initialError ? new RequestFailure(initialError, "No se pudo cargar el reporte. Intenta nuevamente.") : null);
  const [note, setNote] = useState("");
  const [selected, setSelected] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const pending = useRef(false);
  const url = `/web-api/admin/reportes/${id}`;

  function deny(problem: RequestFailure) {
    if ([401, 403].includes(problem.status)) { setReport(null); setNote(""); setSelected(""); }
    setError(problem);
  }
  useEffect(() => {
    if (attempt === 0 && (initialReport || initialError)) return;
    const controller = new AbortController();
    void fetch(url, { cache: "no-store", credentials: "same-origin", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) })
      .then(readResponse<AdminReportDetail>).then(data => {
        if (controller.signal.aborted) return;
        setReport(data); setRevision(value => value + 1); setError(null); setBlocked(false);
        setSelected(previous => transitions[data.estado].some(state => state === previous) ? previous : "");
      }).catch(value => {
        if (controller.signal.aborted) return;
        const problem = failure(value);
        if ([401, 403].includes(problem.status)) { setReport(null); setNote(""); setSelected(""); }
        setError(problem);
      }).finally(() => { if (!controller.signal.aborted) { pending.current = false; setBusy(false); } });
    return () => controller.abort();
  }, [url, attempt, initialReport, initialError]);

  function reload() {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(null); setSaved(false);
    setAttempt(value => value + 1);
  }
  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || blocked || !report) return;
    if ((["Resuelto", "Descartado"].includes(selected) && !note.trim()) || !transitions[report.estado].some(state => state === selected) || Array.from(note.trim()).length > 1000 || note.includes("\0")) {
      setError(new RequestFailure(422, "Selecciona un estado válido. Para resolver o descartar, explica el motivo o la medida tomada.")); return;
    }
    pending.current = true; setBusy(true); setError(null); setSaved(false);
    try {
      const response = await fetch(url, { method: "PATCH", credentials: "same-origin", signal: AbortSignal.timeout(15_000),
        headers: { "Content-Type": "application/json", "X-Haycupo-CSRF": "1" }, body: JSON.stringify({ estado: selected, nota_interna: note.trim() || null }) });
      setReport(await readResponse<AdminReportDetail>(response));
      setRevision(value => value + 1);
      setNote(""); setSelected(""); setSaved(true);
    } catch (value) {
      const problem = failure(value);
      if (problem.status === 409 || problem.status >= 500) setBlocked(true);
      deny(problem);
    } finally { pending.current = false; setBusy(false); }
  }
  if (error && [401, 403].includes(error.status)) return <ReportAccessState status={error.status} />;
  return <section className={styles.panel}>
    <Link href="/admin/reportes">Volver a la bandeja</Link><h1>Reporte #{id}</h1>
    {(!report && !error || busy) && <p role="status">{report ? "Procesando solicitud…" : "Cargando reporte…"}</p>}
    {error && <Card className={styles.contentCard}><p role="alert">{error.message}</p>
      {blocked && <p>Tu nota se conserva. Actualiza el reporte y consulta el historial de acciones antes de tomar otra decisión.</p>}
      <Button variant="secondary" disabled={busy} onClick={reload}>Actualizar reporte</Button></Card>}
    {report && <>
      <Card className={`${styles.contentCard} ${styles.reportBlock}`}>
        <BlockHeading number={1} title="Motivo del reporte" />
        <div className={styles.reportFacts}><span><strong>Categoría:</strong> {report.categoria}</span><span className={styles.badge} data-state={report.estado}>{statusLabels[report.estado]}</span></div>
        <p className={styles.meta}>Reportado por {report.nombre_denunciante || `Usuario #${report.id_denunciante}`} · <time dateTime={report.fecha}>{reportDate(report.fecha)}</time></p>
        <p className={styles.fieldCaption}>Lo que escribió la persona que reportó</p>
        <div className={styles.reasonBox}><p className={styles.reportText}>{report.descripcion}</p></div>
      </Card>
      <ReportedContent report={report} />
      <Card className={`${styles.contentCard} ${styles.reportBlock}`}>
        <BlockHeading number={3} title="Acciones y decisión" />
        {report.contexto?.publicacion ? <PublicationModeration key={revision} report={report} disabled={busy} onChanged={reload} />
          : report.tipo === "Usuario" ? <p className={styles.actionNotice}>Puedes revisar el perfil y registrar tu decisión sobre el reporte. La suspensión de cuentas todavía no está disponible.</p>
          : <p className={styles.actionNotice}>Actualiza el contenido reportado para poder ocultar o restaurar la publicación.</p>}
        <div className={styles.decisionSection}><h3>Decisión sobre este reporte</h3>
          <p className={styles.meta}>En revisión: estás investigando. Resuelto: terminaste y explicas la medida tomada. Descartado: explicas por qué no corresponde actuar.</p>
          {transitions[report.estado].length > 0 ? <form onSubmit={review}><fieldset disabled={busy || blocked} className={styles.reviewForm}>
            <label>Nuevo estado<select value={selected} onChange={event => setSelected(event.target.value)} required>
              <option value="" disabled>Seleccionar estado</option>{transitions[report.estado].map(state => <option key={state} value={state}>{statusLabels[state]}</option>)}
            </select></label>
            <label>Motivo o medida tomada{["Resuelto", "Descartado"].includes(selected) ? " (obligatorio)" : " (opcional)"}<textarea required={["Resuelto", "Descartado"].includes(selected)} rows={3} maxLength={1000} value={note} onChange={event => setNote(event.target.value)} /></label>
            <Button type="submit">{busy ? "Guardando…" : "Guardar cambio"}</Button>
          </fieldset></form> : <><p>Este reporte está cerrado y no admite más transiciones.</p>{note && <label>Nota que estabas editando<textarea readOnly value={note} /></label>}</>}
          <p className={styles.meta}>Cambiar el estado del reporte no oculta ni restaura la publicación. Tu explicación es privada para el equipo administrador.</p>
          {saved && <p role="status">Se guardó el cambio. Puedes verlo en el historial de acciones.</p>}
          <Button variant="secondary" disabled={busy} onClick={reload}>Consultar estado actualizado</Button>
        </div>
      </Card>
      <ReportHistory report={report} />
    </>}
  </section>;
}

function PublicationModeration({ report, disabled, onChanged }: { report: AdminReportDetail; disabled: boolean; onChanged: () => void }) {
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const operation = useRef<{ body: string; key: string } | null>(null);
  const lock = useRef(false);
  const publication = report.contexto?.publicacion;
  async function moderate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!publication || lock.current || blocked || !reason.trim()) return;
    if (!confirming) { setConfirming(true); return; }
    const body = JSON.stringify({ oculta: !publication.oculta, oculta_esperada: publication.oculta, motivo: reason.trim(), id_reporte: report.id_reporte });
    if (operation.current?.body !== body) operation.current = { body, key: crypto.randomUUID() };
    lock.current = true; setBusy(true); setError("");
    try {
      await readResponse(await fetch(`/web-api/admin/publicaciones/${publication.id_publicacion}/moderacion`, { method: "PATCH", credentials: "same-origin", signal: AbortSignal.timeout(15_000), headers: { "Content-Type": "application/json", "X-Haycupo-CSRF": "1", "Idempotency-Key": operation.current.key }, body }));
      setReason(""); setConfirming(false); setBlocked(true); onChanged();
    } catch (value) { setError(failure(value).message); setBlocked(true); }
    finally { lock.current = false; setBusy(false); }
  }
  if (!publication) return null;
  return <div className={styles.moderationSection}>
    <h3>{publication.oculta ? "Restaurar publicación" : "Ocultar publicación"}</h3>
    <p className={styles.meta}>{publication.oculta ? "La publicación está oculta. Restaurarla permite que vuelva a mostrarse si el aviso tiene cupos y sigue abierto." : "Ocultarla la retira del inicio, las búsquedas y el detalle público. El arriendo, sus integrantes y conversaciones se conservan."}</p>
      <form onSubmit={moderate}><fieldset disabled={disabled || busy || blocked} className={styles.reviewForm}>
        <label>Motivo de la medida<textarea required maxLength={1000} rows={3} value={reason} onChange={event => { setReason(event.target.value); setConfirming(false); }} /></label>
        {confirming && <p role="alert">Confirma que quieres {publication.oculta ? "restaurar" : "ocultar"} esta publicación. El motivo quedará en el historial de acciones.</p>}
        <div className={styles.pages}><Button type="submit">{busy ? "Aplicando…" : confirming ? "Confirmar medida" : publication.oculta ? "Restaurar publicación" : "Ocultar publicación"}</Button>{confirming && <Button variant="secondary" onClick={() => setConfirming(false)}>Cancelar</Button>}</div>
      </fieldset></form>
      {error && <p role="alert">{error} Consulta el estado actualizado antes de volver a decidir.</p>}
  </div>;
}

function BlockHeading({ number, title }: { number: number; title: string }) {
  return <div className={styles.blockHeading}><span aria-hidden="true">{number}</span><h2>{title}</h2></div>;
}

function ReportedContent({ report }: { report: AdminReportDetail }) {
  const context = report.contexto, publication = context?.publicacion, person = context?.persona;
  return <Card className={`${styles.contentCard} ${styles.reportBlock}`}>
    <BlockHeading number={2} title={report.tipo === "Usuario" ? "Cuenta reportada" : "Publicación reportada"} />
    <p className={styles.meta}>Información actual para comparar con el motivo del reporte. Puede haber cambiado desde que lo enviaron.</p>
    {!context?.disponible && <p role="status">No se pudo recuperar el contenido actual. Actualiza el reporte antes de aplicar una medida.</p>}
    {person && <><h3>{person.nombre}</h3><p>{[person.ciudad, person.ocupacion].filter(Boolean).join(" · ")}</p><p className={styles.reportText}>{person.sobre_mi || "Esta cuenta no tiene una presentación pública."}</p><Link href={`/personas/${person.id_usuario_PK}`}>Abrir perfil</Link></>}
    {publication && <>
      <div className={styles.contextHeading}><h3>{publication.titulo}</h3><span className={styles.badge} data-state={publication.oculta ? "Descartado" : "Resuelto"}>{publication.oculta ? "Oculta por moderación" : "Sin restricción de moderación"}</span></div>
      <p>{publication.nombre_propietario || `Propietario #${publication.id_propietario}`} · {publication.ubicacion} · {new Intl.NumberFormat("es-CL").format(publication.precio)} CLP</p>
      <p>Estado del aviso: {publication.estado}</p><p className={styles.reportText}>{publication.descripcion}</p>
      <Link href={`/publicaciones/${publication.id_publicacion}`}>Abrir publicación</Link>
    </>}
  </Card>;
}

function ReportHistory({ report }: { report: AdminReportDetail }) {
  const visibility = report.contexto?.publicacion?.historial ?? [];
  const changes = report.historial.map(entry => ({ key: `estado-${entry.id_actuacion}`, title: `Estado del reporte: ${statusLabels[entry.estado_anterior]} → ${statusLabels[entry.estado_nuevo]}`, administrator: entry.nombre_administrador || `Administrador #${entry.id_administrador}`, date: entry.fecha, reason: entry.nota_interna }));
  const measures = visibility.filter(entry => entry.id_reporte === report.id_reporte).map(entry => ({ key: `medida-${entry.id_actuacion}`, title: entry.oculta_nueva ? "Publicación ocultada" : "Publicación restaurada", administrator: entry.nombre_administrador || `Administrador #${entry.id_administrador}`, date: entry.fecha, reason: entry.motivo }));
  const current = [...changes, ...measures].sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
  const other = visibility.filter(entry => entry.id_reporte !== report.id_reporte);
  return <Card className={`${styles.contentCard} ${styles.reportBlock}`}>
    <BlockHeading number={4} title="Historial de acciones" />
    <p className={styles.meta}>Aquí queda guardado quién actuó, cuándo y por qué. Se completa automáticamente al aplicar una medida o guardar una decisión.</p>
    <h3>Acciones de este reporte #{report.id_reporte}</h3>
    {current.length ? <ul className={styles.actionHistory}>{current.map(entry => <li key={entry.key}><strong>{entry.title}</strong><p className={styles.meta}>{entry.administrator} · <time dateTime={entry.date}>{reportDate(entry.date)}</time></p><p className={styles.reportText}>{entry.reason || "Sin nota adicional."}</p></li>)}</ul> : <p>Aún no hay acciones registradas para este reporte.</p>}
    {other.length > 0 && <details className={styles.otherHistory}><summary>Ver {other.length} acciones de otros reportes sobre esta publicación</summary>
      <p className={styles.meta}>Estas medidas pertenecen a otros casos sobre la misma publicación; no son decisiones del reporte #{report.id_reporte}.</p>
      <ul className={styles.actionHistory}>{other.map(entry => <li key={entry.id_actuacion}><strong>{entry.oculta_nueva ? "Publicación ocultada" : "Publicación restaurada"}</strong><p className={styles.meta}>{entry.nombre_administrador || `Administrador #${entry.id_administrador}`} · {reportDate(entry.fecha)}</p>{entry.id_reporte ? <Link href={`/admin/reportes/${entry.id_reporte}`}>Ver reporte #{entry.id_reporte}</Link> : <p>Medida administrativa sin reporte asociado.</p>}<p className={styles.reportText}>{entry.motivo}</p></li>)}</ul>
    </details>}
  </Card>;
}
