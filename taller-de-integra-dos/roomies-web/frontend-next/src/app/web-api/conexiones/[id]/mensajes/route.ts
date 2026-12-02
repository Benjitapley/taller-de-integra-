import { contactResource } from "@/lib/conexiones/resources";
type Context = { params: Promise<{id:string}> };
export async function GET(request:Request, context:Context) { return contactResource(request,(await context.params).id,"mensajes"); }
export async function POST(request:Request, context:Context) { return contactResource(request,(await context.params).id,"mensajes"); }
