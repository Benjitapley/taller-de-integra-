"use client";

import { useEffect, useState } from "react";
import styles from "./AppShell.module.css";
import { submitAuth } from "@/features/auth/client";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function UserMenu() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [administrator, setAdministrator] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/web-api/admin", { cache: "no-store", signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setAdministrator(response.ok); })
      .catch(() => { /* Administrative data remains protected by the backend. */ });
    return () => controller.abort();
  }, []);
  async function logout() {
    if (pending) return;
    setPending(true);
    const result = await submitAuth("logout", {});
    setPending(false);
    if (result.ok || [401, 403].includes(result.status)) { router.replace("/"); router.refresh(); }
    else setMessage(`${result.message} No se confirmó la revocación; vuelve a intentar cerrar sesión.`);
  }
  return <div className={styles.userMenu}>
    {administrator && <Link href="/admin" className={styles.adminLink}>Panel administrativo</Link>}
    <button type="button" onClick={logout} disabled={pending}>{pending ? "Cerrando sesión…" : "Cerrar sesión"}</button>
    {message && <p role="alert">{message}</p>}
  </div>;
}
