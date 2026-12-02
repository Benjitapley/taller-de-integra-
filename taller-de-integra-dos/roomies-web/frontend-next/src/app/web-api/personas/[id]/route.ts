import { contactResource } from "@/lib/conexiones/resources";
export async function GET(request:Request, context:{params:Promise<{id:string}>}) { return contactResource(request,(await context.params).id,"perfil"); }
