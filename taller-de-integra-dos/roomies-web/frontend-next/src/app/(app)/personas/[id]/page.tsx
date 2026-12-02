import { notFound } from "next/navigation";
import PersonProfile from "@/features/inicio/PersonProfile";
export default async function Page({params}:{params:Promise<{id:string}>}) {const {id}=await params;if(!/^[1-9]\d{0,9}$/.test(id))notFound();return <PersonProfile key={id} id={id}/>;}
