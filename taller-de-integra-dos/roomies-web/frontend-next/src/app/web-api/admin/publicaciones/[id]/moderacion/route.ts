import { handlePublicationModeration } from "@/lib/admin/moderation";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return handlePublicationModeration(request, (await context.params).id);
}
