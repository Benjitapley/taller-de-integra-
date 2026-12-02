import type { Metadata } from "next";
import PublicationChooser from "@/features/publicaciones/PublicationChooser";

export const metadata: Metadata = { title: "Publicar | ¿Hay cupo?" };

export default function Publish() {
  return <main>
    <PublicationChooser />
  </main>;
}
