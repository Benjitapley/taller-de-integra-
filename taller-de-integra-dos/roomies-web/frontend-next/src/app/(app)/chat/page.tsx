import type { Metadata } from "next";
import ChatHubPage from "@/features/recorrido/ChatHubPage";

export const metadata: Metadata = { title: "Chat | ¿Hay cupo?" };
export default function ChatPage() { return <ChatHubPage />; }
