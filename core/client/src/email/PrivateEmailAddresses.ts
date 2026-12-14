/**
 * Whether any of the email addresses the vault routes mail to is on a private email domain (hidden ones included), so
 * the mailbox can receive emails. False means the user has no private email address yet.
 */
export function hasPrivateEmailAddress(routableAddresses: readonly string[], privateDomains: readonly string[]): boolean {
  const domains = new Set(privateDomains.map(domain => domain.trim().toLowerCase()).filter(domain => domain.length > 0));
  return routableAddresses.some(address => domains.has(address.slice(address.lastIndexOf('@') + 1).trim().toLowerCase()));
}
