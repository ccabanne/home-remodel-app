export function parseAllowedEmails(
  raw: string | undefined = process.env.ALLOWED_EMAILS
): Set<string> {
  if (!raw || !raw.trim()) {
    return new Set();
  }
  const emails = raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return new Set(emails);
}

/**
 * Fail-closed household allowlist gate.
 * Empty or unset ALLOWED_EMAILS rejects every account.
 */
export function isEmailAllowed(
  email: string | null | undefined,
  rawAllowlist: string | undefined = process.env.ALLOWED_EMAILS
): boolean {
  if (!email) {
    return false;
  }
  const allowed = parseAllowedEmails(rawAllowlist);
  if (allowed.size === 0) {
    return false;
  }
  return allowed.has(email.trim().toLowerCase());
}
