"use client";
import { useState } from "react";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import type { IntegranteArriendoDto } from "./types";
import styles from "./recorrido.module.css";
export default function ChangeResponsible({rentalId,members,onChanged}:{rentalId:string;members:IntegranteArriendoDto[];onChanged:()=>void}) {
  const current=members.find(member=>member.es_responsable)?.id_usuario;
  const [selected,select]=useState(String(current??""));const [busy,setBusy]=useState(false);const [error,setError]=useState("");
  async function save() {
    if(busy||!selected) return;setBusy(true);setError("");
    try {const response=await fetch(`/web-api/arriendos/${rentalId}/responsable`,{method:"PATCH",headers:{"Content-Type":"application/json","X-Haycupo-CSRF":"1"},body:JSON.stringify({id_usuario:Number(selected)})});if(!response.ok) throw new Error((await response.json()).detail);onChanged();}
    catch(failure){setError(failure instanceof Error?failure.message:"No se confirmó el cambio.");}finally{setBusy(false);}
  }
  return <Card className={styles.groupCard}><h2>Cambiar responsable de convivencia</h2><p>El responsable puede asignar tareas. Los demás residentes pueden proponer tareas para cualquiera.</p><div className={styles.taskToolbar}><label>Residente responsable<select aria-label="Residente responsable" value={selected} disabled={busy} onChange={event=>select(event.target.value)}><option value="" disabled>Selecciona un residente</option>{members.filter(member=>member.activo).map(member=><option key={member.id_usuario} value={member.id_usuario}>{member.nombre||"Residente"}</option>)}</select></label><Button disabled={busy||!selected||Number(selected)===current} onClick={()=>void save()}>{busy?"Guardando…":"Cambiar responsable"}</Button></div>{error&&<p role="alert">{error}</p>}</Card>;
}
