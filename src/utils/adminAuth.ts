export const STBA_ADMIN_EMAILS = [
  "jeremyobush@outlook.com",
  "ststsapprovedministry@gmail.com",
  "admin@stba.org",
];

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return STBA_ADMIN_EMAILS.includes(String(email).trim().toLowerCase());
}
