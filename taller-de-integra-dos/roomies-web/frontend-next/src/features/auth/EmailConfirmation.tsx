import VerificationForm from "./VerificationForm";
import styles from "./auth.module.css";

export default function EmailConfirmation({ error = "", notice = "" }: { error?: string; notice?: string }) {
  return <section className={styles.confirmation}>
    {notice && <p role="status" className={styles.formMessage}>{notice}</p>}
    {error && <p role="alert" className={styles.errorMessage}>{error}</p>}
    <VerificationForm supabase showFlowLinks={false} />
  </section>;
}
