import Button from "@/components/ui/Button";
import styles from "./auth.module.css";

// Pending follows the actual request; no artificial delay or simulated success.
export default function SubmitButton({ children, pending = false, disabled = false, name, value, variant = "primary", pendingLabel = "Procesando…", type = "submit", onClick }: {
  children: React.ReactNode; pending?: boolean; name?: string; value?: string;
  variant?: "primary" | "secondary"; pendingLabel?: string; type?: "submit" | "button"; onClick?: () => void; disabled?: boolean;
}) {
  return <Button className={styles.submit} type={type} onClick={onClick} name={name} value={value} variant={variant} disabled={pending || disabled} aria-busy={pending}>
    {pending ? <><span className={styles.spinner} aria-hidden="true" />{pendingLabel}</> : children}
  </Button>;
}
