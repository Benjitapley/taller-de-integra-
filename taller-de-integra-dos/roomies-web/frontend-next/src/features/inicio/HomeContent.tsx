"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Tabs from "@/components/ui/Tabs";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Icon from "@/components/ui/Icon";
import { routes } from "@/config/navigation";
import { apiRequest, type ApiPath } from "@/lib/api/client";
import { publicationPage, appendPublications, type Publication } from "../publicaciones/contracts";
import { CatalogLocationFilters } from "../publicaciones/LocationFields";
import styles from "./inicio.module.css";

const items = [{ value: "arriendos", label: "ARRIENDOS" }, { value: "personas", label: "PERSONAS" }] as const;
type SearchFilters = {
  consulta: string;
  precio_min: string;
  precio_max: string;
  cupos_disponibles: string;
  id_region: string;
  id_comuna: string;
  categoria: string;
  tipo_vivienda: string;
  mascota: string;
  presupuesto_max: string;
  edad_min: string;
  edad_max: string;
  ocupacion: string;
};
type Person = {
  id_usuario_PK: number;
  nombre: string;
  foto_perfil: string | null;
  presupuesto: number | null;
  edad: number | null;
  ciudad: string | null;
  zona_interes: string | null;
  ocupacion: string | null;
};

const emptyFilters: SearchFilters = {
  consulta: "", precio_min: "", precio_max: "", cupos_disponibles: "", categoria: "",
  tipo_vivienda: "", mascota: "", presupuesto_max: "", ocupacion: "", id_region: "", id_comuna: "", edad_min: "", edad_max: "",
};

function publicationFilters(filters: SearchFilters, cursor?: string) {
  const query = new URLSearchParams({ limite: "20" });
  if (cursor) query.set("cursor", cursor);
  for (const field of ["consulta", "precio_min", "precio_max", "cupos_disponibles", "tipo_vivienda", "mascota", "id_region", "id_comuna"] as const) {
    if (filters[field]) query.set(field, filters[field]);
  }
  return query;
}

function records(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new Error("La API devolvió una respuesta no válida.");
  return value.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("La API devolvió un resultado no válido.");
    return item as Record<string, unknown>;
  });
}

function people(value: unknown): Person[] {
  return records(value).map((item) => {
    if (!Number.isSafeInteger(item.id_usuario_PK) || typeof item.nombre !== "string") {
      throw new Error("La API devolvió un perfil no válido.");
    }
    return {
      id_usuario_PK: item.id_usuario_PK as number, nombre: item.nombre,
      foto_perfil: typeof item.foto_perfil === "string" && /^(?:https?:\/\/|\/imagenes\/)/i.test(item.foto_perfil) ? item.foto_perfil : null,
      edad: typeof item.edad === "number" ? item.edad : null, ciudad: typeof item.ciudad === "string" ? item.ciudad : null,
      presupuesto: typeof item.presupuesto === "number" ? item.presupuesto : null,
      zona_interes: typeof item.zona_interes === "string" ? item.zona_interes : null,
      ocupacion: typeof item.ocupacion === "string" ? item.ocupacion : null,
    };
  });
}

function price(value: number | string) {
  return new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 2 }).format(Number(value));
}

function PersonAvatar({ person }: { person: Person }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.avatar}>{person.foto_perfil && !failed
    ? <Image src={person.foto_perfil} alt={`Fotografía de ${person.nombre}`} width={64} height={64} unoptimized referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    : person.nombre.trim().slice(0, 1).toUpperCase() || "?"}</span>;
}

export default function HomeContent() {
  const params = useSearchParams();
  const router = useRouter();
  const value = items.some(item => item.value === params.get("vista")) ? params.get("vista")! : "arriendos";
  const isPeople = value === "personas";
  const loadingMoreRef = useRef(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const [filters, setFilters] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [sending, setSending] = useState<number | null>(null);
  const [connectionMessage, setConnectionMessage] = useState("");
  const [connections, setConnections] = useState<Record<number,{id:number;estado:string}>>({});
  useEffect(()=>{
    const controller=new AbortController();
    void (async()=>{try{
      const responses=await Promise.all(["/web-api/auth/sesion",...['aceptadas','recibidas','enviadas'].map(view=>`/web-api/conexiones?vista=${view}`)].map(url=>fetch(url,{cache:"no-store",signal:controller.signal})));
      if(responses.some(response=>!response.ok))return;
      const [session,...lists]=await Promise.all(responses.map(response=>response.json()));
      const mine=session.user?.id_usuario;const next:Record<number,{id:number;estado:string}>={};
      for(const item of lists.flat()) if(['Pendiente','Aceptada'].includes(item.estado)) {
        const person=item.id_solicitante_FK===mine?item.id_receptor_FK:item.id_solicitante_FK;
        if(!next[person]||item.estado==='Aceptada')next[person]={id:item.id_conexion,estado:item.estado};
      }
      if(!controller.signal.aborted)setConnections(next);
    }catch{/* El envío seguirá verificando la relación en el servidor. */}})();
    return()=>controller.abort();
  },[]);
  const [results, setResults] = useState<{
    key: string;
    listings: Publication[];
    profiles: Person[];
    error: string;
    moreError: string;
    cursor: string | null;
  } | null>(null);
  const requestKey = JSON.stringify([isPeople, applied, retry]);
  const currentResults = results?.key === requestKey ? results : null;
  const loading = currentResults === null;
  const error = currentResults?.error ?? "";
  const listings = currentResults?.listings ?? [];
  const profiles = currentResults?.profiles ?? [];

  useEffect(() => {
    if (results?.key === requestKey) return;
    const controller = new AbortController();
    const query = isPeople ? new URLSearchParams() : publicationFilters(applied);
    if (isPeople) {
      if (applied.consulta.trim()) query.set("consulta", applied.consulta.trim());
      for (const key of ["edad_min","edad_max","id_region","id_comuna"] as const) if (applied[key]) query.set(key,applied[key]);
      if (applied.ocupacion) query.set("ocupacion", applied.ocupacion);
    }
    const suffix: "" | `?${string}` = query.size ? `?${query.toString()}` : "";
    const path: ApiPath = isPeople
      ? `/web-api/conexiones/personas${suffix}`
      : `/api/publicaciones${suffix}`;
    apiRequest<unknown>(path, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) })
      .then((result) => {
        if (controller.signal.aborted) return;
        const page = isPeople ? null : publicationPage(result);
        setResults({
          key: requestKey,
          listings: page?.items ?? [],
          cursor: page?.siguiente_cursor ?? null,
          profiles: isPeople ? people(result) : [],
          error: "",
          moreError: "",
        });
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setResults({
          key: requestKey,
          listings: [],
          cursor: null,
          profiles: [],
          error: reason instanceof Error ? reason.message : "No se pudo cargar el listado.",
          moreError: "",
        });
      });
    return () => controller.abort();
  }, [applied, isPeople, requestKey, results?.key]);

  async function loadMore() {
    if (loadingMoreRef.current || !currentResults?.cursor) return;
    const key = requestKey;
    const cursor = currentResults.cursor;
    loadingMoreRef.current = true; setLoadingMore(true);
    const query = publicationFilters(applied, cursor);
    try {
      const page = publicationPage(await apiRequest(`/api/publicaciones?${query}`, { signal: AbortSignal.timeout(15_000) }));
      if (page.siguiente_cursor === cursor) throw new Error("Cursor repetido");
      setResults(current => current?.key === key ? { ...current, listings: appendPublications(current.listings, page.items), cursor: page.siguiente_cursor, moreError: "" } : current);
    } catch {
      setResults(current => current?.key === key ? { ...current, moreError: "No se pudo cargar la siguiente página. Puedes reintentar." } : current);
    } finally { loadingMoreRef.current = false; setLoadingMore(false); }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApplied({ ...filters });
  }

  function clearFilters() {
    setFilters(emptyFilters);
    setApplied(emptyFilters);
  }

  async function connect(id: number) {
    if (sending !== null) return;
    setSending(id); setConnectionMessage("");
    try {
      const response = await fetch("/web-api/conexiones", { method: "POST", headers: { "Content-Type": "application/json", "X-Haycupo-CSRF": "1" }, body: JSON.stringify({ id_receptor_FK: id }) });
      if (response.status === 401) { router.replace("/"); return; }
      if(response.ok){const item=await response.json();setConnections(previous=>({...previous,[id]:{id:item.id_conexion,estado:item.estado}}));}
      setConnectionMessage(response.ok ? "Solicitud enviada. Puedes consultarla en Mis conexiones." : "No se pudo enviar la solicitud. Revisa si ya existe una conexión con esta persona.");
    } catch { setConnectionMessage("No se pudo confirmar la solicitud. Revisa Mis conexiones antes de volver a intentarlo."); }
    finally { setSending(null); }
  }

  return <Tabs items={items} value={value} label="Tipo de búsqueda" onChange={(next) => {
    const query = new URLSearchParams(params.toString());
    query.set("vista", next);
    router.push(`${routes.home}?${query}`, { scroll: false });
  }}>
    <form className={styles.searchForm} onSubmit={search}>
      <div className={styles.searchRow}><label className={styles.search} aria-label="Buscar publicaciones y personas">
        <Icon name="search" size={22} />
        <input aria-label={isPeople ? "Buscar personas por nombre o palabra clave" : "Buscar por título, comuna o descripción"} value={filters.consulta}
          onChange={(event) => setFilters({ ...filters, consulta: event.target.value })} maxLength={250}
          placeholder={isPeople ? "Nombre, comuna o palabra clave..." : "Comuna, sector o palabra clave..."} />
      </label>
      <Button type="submit">{loading ? "Buscando…" : "Buscar"}</Button></div>
      <div className={styles.filterBar}><span>{isPeople ? "Edad · Comuna · Ocupación" : "Precio · Comuna · Cupos"}</span><Button type="button" variant="secondary" aria-expanded={filtersOpen} aria-controls="publication-filters" onClick={() => setFiltersOpen(open => !open)}>Filtros</Button></div>
      <div id="publication-filters" className={styles.filterGrid} hidden={!filtersOpen}>
        {isPeople ? <>
          <CatalogLocationFilters communeLabel="Comuna de interés" regionId={filters.id_region} communeId={filters.id_comuna} onChange={(id_region,id_comuna)=>setFilters(current=>({...current,id_region,id_comuna}))} />
          <label>Edad mínima<input type="number" min="18" max="120" value={filters.edad_min} onChange={event=>setFilters({...filters,edad_min:event.target.value})} /></label>
          <label>Edad máxima<input type="number" min="18" max="120" value={filters.edad_max} onChange={event=>setFilters({...filters,edad_max:event.target.value})} /></label>
          <label>Ocupación<select value={filters.ocupacion} onChange={(event) => setFilters({ ...filters, ocupacion: event.target.value })}>
            <option value="">Todas</option><option>Estudiante</option><option>Trabajador</option><option>Ambos</option>
          </select></label>
        </> : <>
          <CatalogLocationFilters regionId={filters.id_region} communeId={filters.id_comuna}
            onChange={(id_region, id_comuna) => setFilters(current => ({ ...current, id_region, id_comuna }))} />
          <label>Precio mínimo (CLP)<input type="number" min="0" max="10000000" step="1" value={filters.precio_min}
            onChange={(event) => setFilters({ ...filters, precio_min: event.target.value })} /></label>
          <label>Precio máximo (CLP)<input type="number" min="0" max="10000000" step="1" value={filters.precio_max}
            onChange={(event) => setFilters({ ...filters, precio_max: event.target.value })} /></label>
          <label>Cupos exactos<input type="number" min="1" max="2147483647" step="1" placeholder="Cualquier cantidad"
            value={filters.cupos_disponibles} onChange={(event) => setFilters({ ...filters, cupos_disponibles: event.target.value })} /></label>
          <label>Vivienda<select value={filters.tipo_vivienda} onChange={(event) => setFilters({ ...filters, tipo_vivienda: event.target.value })}>
            <option value="">Todos los tipos</option><option value="Casa">Casa</option><option value="Departamento">Departamento</option><option value="Habitacion">Habitación</option>
          </select></label>
          <label>Mascotas<select value={filters.mascota} onChange={(event) => setFilters({ ...filters, mascota: event.target.value })}>
            <option value="">Indiferente</option><option value="si">Acepta</option><option value="no">No acepta</option>
          </select></label>
        </>}
      </div>
      <div className={styles.filterActions}>
        <Button type="button" variant="secondary" onClick={clearFilters}>Limpiar filtros</Button></div>
    </form>

    <div className={styles.sectionHeading}><h2>{isPeople ? "Encuentra roomies" : "Publicaciones recientes"}</h2>
      {!loading && !error && <small>{isPeople ? profiles.length : listings.length} resultados</small>}</div>
    {loading && <p role="status">Cargando resultados…</p>}
    {error && <p className={styles.error} role="alert">{error} <Button onClick={() => currentResults?.cursor ? void loadMore() : setRetry(value => value + 1)}>Reintentar</Button></p>}
    {connectionMessage && <p role="status">{connectionMessage} <Link href="/mis-conexiones">Ver conexiones</Link></p>}
    {!loading && !error && isPeople && (profiles.length
      ? <div className={styles.personGrid}>{profiles.map((person) => <article className={styles.personCard} key={person.id_usuario_PK}>
        <PersonAvatar key={person.foto_perfil} person={person} />
        <div><h3><Link href={`/personas/${person.id_usuario_PK}`}>{person.nombre}</Link></h3><p>{person.edad !== null ? `${person.edad} años · ` : ""}{person.ciudad || person.zona_interes || "Comuna no informada"}</p><p>{person.ocupacion || "Ocupación no informada"}</p>
          </div>
        <div className={styles.personActions}>
          {connections[person.id_usuario_PK]?.estado==='Aceptada' ? <Link className={styles.profileDisclosure} href={`/mis-conexiones?chat=${connections[person.id_usuario_PK].id}`}>Conversar</Link> : <Button disabled={sending !== null || connections[person.id_usuario_PK]?.estado==='Pendiente'} onClick={() => void connect(person.id_usuario_PK)}>{connections[person.id_usuario_PK]?.estado==='Pendiente' ? "Solicitud pendiente" : sending === person.id_usuario_PK ? "Enviando…" : "Enviar solicitud"}</Button>}
        </div>
      </article>)}</div>
      : <EmptyState icon="user" title="No hay personas para estos filtros" description="Prueba con otro nombre, rango de edad, comuna u ocupación." />)}
    {!loading && !isPeople && (listings.length
      ? <div className={styles.listingGrid}>{listings.map((publication) => <article className={styles.listingCard} key={publication.id_publicacion}>
        {publication.imagenes[0]?.url && <Image className={styles.publicationImage} src={publication.imagenes[0].url} alt="" width={180} height={140} unoptimized />}
        <div className={styles.publicationDetails}><p className={styles.badge}>{publication.tipo === "Compartida" ? "Busco roomies" : "Arriendo del propietario"}</p>
          <h3><Link href={`/publicaciones/${publication.id_publicacion}`}>{publication.titulo}</Link></h3><p>⌖ {publication.comuna?.nombre ?? publication.ubicacion}</p><strong>{price(publication.precio)}</strong>
          <small>{publication.tipo === "Compartida" ? `Aviso para compartir · Busca ${publication.cupos_totales ?? "—"} personas · Precio por persona` : `${publication.tipo_vivienda || "Vivienda sin especificar"} · ${publication.cupos_disponibles ?? "Por confirmar"} cupos disponibles`}</small>
          {publication.descripcion && <p className={styles.description}>{publication.descripcion}</p>}</div>
      </article>)}</div>
      : !error && <EmptyState icon="home" title="No hay publicaciones para estos filtros" description="Prueba con otros términos o amplía los filtros de precio y vivienda." />)}
    {!isPeople && currentResults?.moreError && <p role="alert">{currentResults.moreError}</p>}
    {!isPeople && currentResults?.cursor && <Button disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? "Cargando..." : "Cargar más"}</Button>}
    {!isPeople && !loading && !currentResults?.cursor && listings.length > 0 && <p role="status">No hay más publicaciones.</p>}
  </Tabs>;
}
