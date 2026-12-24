/**
 * What this app may email (Grahm, 2026-12-24).
 *
 * The one email it can send is a sign-in code, to one person, when that person
 * asks for it on the sign-in page. It never emails a team or a list, and it is
 * not a messaging tool. Ask Grahm before adding or turning on anything that
 * sends a message to anyone. email-policy.test.ts fails if a second way to
 * send mail appears in the code.
 */

/** OFF while the site is in demo mode: only ADMIN_EMAILS can get a code. Needs Grahm's OK to turn on. */
export const SIGN_IN_EMAILS_FOR_EVERYONE: boolean = false;

export function parseAdminEmails(raw: string | undefined): string[] {
  return (raw ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

/** May this address be sent a sign-in code? `known` means someone has given it access to a league. */
export function maySendSignInCode(email: string, opts: { admins: string[]; known: boolean; everyone?: boolean }): boolean {
  if (opts.admins.includes(email)) return true;
  return (opts.everyone ?? SIGN_IN_EMAILS_FOR_EVERYONE) && opts.known;
}
