"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import Card from "@/components/ui/Card";
import ContactPublisherButton from "@/features/publicaciones/ContactPublisherButton";
type Person = {nombre:string;edad:number|null;ciudad:string|null;zona_interes:string|null;ocupacion:string|null;sobre_mi:string|null};
export default function PersonProfile({id}:{id:string}) {
  const [person,setPerson]=useState<Person|null>(null);const [error,setError]=useState("");
  useEffect(()=>{const controller=new AbortController();fetch(`/web-api/personas/${id}`,{cache:"no-store",signal:controller.signal}).then(async response=>{if(!response.ok)throw new Error();const data=await response.json();if(!controller.signal.aborted)setPerson(data);}).catch(()=>{if(!controller.signal.aborted)setError("No pudimos cargar este perfil.");});return()=>controller.abort();},[id]);
  return <main><PageHeader title={person?.nombre??"Perfil de roomie"} description="Conoce a la persona antes de enviarle una solicitud."/><p><Link href="/inicio?vista=personas">Volver a Personas</Link></p><Card style={{padding:24,maxWidth:720}}>{error?<p role="alert">{error}</p>:person?<><p>{person.edad!==null?`${person.edad} años · `:""}{person.ciudad||person.zona_interes||"Comuna no informada"}</p><p>{person.ocupacion||"Ocupación no informada"}</p><h2>Sobre mí</h2><p>{person.sobre_mi||"Esta persona todavía no ha compartido una presentación."}</p><ContactPublisherButton userId={Number(id)} label="Enviar solicitud" /><p><Link href="/mis-conexiones">Ver mis contactos y conversar</Link></p></>:<p role="status">Cargando perfil…</p>}</Card></main>;
}
