"use client";
import { useEffect, useState } from "react";
import SubmitButton from "./SubmitButton";
import VerificationForm from "./VerificationForm";
import { submitAuth } from "./client";
import styles from "./auth.module.css";

export default function EmailConfirmation({ error = "", notice = "" }: { error?: string; notice?: string }) {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [retryAt, setRetryAt] = useState(0);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try { setEmail(window.sessionStorage.getItem("roomies_pending_email") ?? ""); }
      catch { setEmail(""); }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  async function resend() {
    if (!email || pending) return;
    if (Date.now() < retryAt) { setFailed(true); setMessage("Espera antes de volver a solicitar el código."); return; }
    setPending(true);
    const result = await submitAuth("reenviar-codigo", { correo: email });
    setPending(false);
    setFailed(!result.ok);
    setMessage(result.message);
    if (result.retryAfter) setRetryAt(Date.now() + result.retryAfter * 1000);
  }

  return <section className={styles.confirmation}>
    {notice && <p role="status" className={styles.formMessage}>{email ? `Enviamos un código a ${email}. Escríbelo aquí para verificar tu cuenta.` : "Enviamos un código al correo de registro. Escríbelo aquí para verificar tu cuenta."}</p>}
    {error && <p role="alert" className={styles.errorMessage}>{error}</p>}
    <VerificationForm supabase showFlowLinks={false} showCodeResend={false} />
    <div className={styles.resendSection}>
      <p>¿No recibiste el enlace o el código?</p>
      <SubmitButton type="button" pending={pending} disabled={!email} onClick={resend} variant="secondary">Reenviar código</SubmitButton>
      {message && <p role={failed ? "alert" : "status"} className={failed ? styles.errorMessage : styles.formMessage}>{message}</p>}
    </div>
  </section>;
}
