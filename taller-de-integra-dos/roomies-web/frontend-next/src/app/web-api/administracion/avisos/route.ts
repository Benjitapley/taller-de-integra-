import { handleAdministration } from "@/lib/administration";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export function GET(request: Request) { return handleAdministration(request, false); }
