// Login accounts are created by app/api/usuarios/route.ts as
// `<usuario>@optimo.local` — a synthetic address, never a real mailbox,
// because the staff logs in with a plain username. Anywhere we show "who
// did this", strip that suffix back off so the UI reads "cajera1" instead
// of "cajera1@optimo.local". A real address (the owner's own account)
// passes through untouched.
export const DOMINIO_INTERNO = "optimo.local";

const DOMINIO_INTERNO_SUFIJO = `@${DOMINIO_INTERNO}`;

export function nombreVisibleDeCorreo(email: string | null | undefined): string {
  if (!email) return "—";
  return email.endsWith(DOMINIO_INTERNO_SUFIJO)
    ? email.slice(0, -DOMINIO_INTERNO_SUFIJO.length)
    : email;
}
