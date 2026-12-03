import type { User } from "@supabase/supabase-js";

export function esAdministrador(user?: User) {
  return (
    !!user?.email_confirmed_at &&
    !user.is_anonymous &&
    user.app_metadata?.rol === "admin"
  );
}
