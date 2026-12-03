"use client";

import { useEffect, useState } from "react";
import styles from "./AppShell.module.css";
import { submitAuth } from "@/features/auth/client";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";

export default function UserMenu() {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [administrator, setAdministrator] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let checking = false;
    async function check() {
      if (checking || document.visibilityState === "hidden") return;
      checking = true;
      try {
        // The menu needs authorization, not the entire cross-service dashboard.
        const response = await fetch("/web-api/admin/reportes", { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]) });
        if (!controller.signal.aborted) {
          if (response.ok) setAdministrator(true);
          else if (response.status === 401 || response.status === 403) setAdministrator(false);
        }
      } catch { /* A transient outage must not erase a confirmed permission. */ }
      finally { checking = false; }
    }
    void check();
    const interval = setInterval(() => void check(), 30_000);
    window.addEventListener("focus", check);
    return () => { controller.abort(); clearInterval(interval); window.removeEventListener("focus", check); };
  }, [pathname]);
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
