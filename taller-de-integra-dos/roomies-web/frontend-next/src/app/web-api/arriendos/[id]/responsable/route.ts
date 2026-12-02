import { changeResponsible } from "@/lib/recorrido/responsible";
export async function PATCH(request:Request,context:{params:Promise<{id:string}>}) {return changeResponsible(request,(await context.params).id);}
