import { FieldKey, ItemTypes } from '@aliasvault/models/vault';

import type { Item } from '@aliasvault/models/vault';

/**
 * The first non-empty value of a field.
 * @param item - The item
 * @param fieldKey - The system field key
 * @returns The value, or an empty string
 */
function firstValue(item: Item, fieldKey: string): string {
  const value = item.Fields.find(field => field.FieldKey === fieldKey)?.Value;
  const values = Array.isArray(value) ? value : [value];
  return values.find(entry => typeof entry === 'string' && entry.trim() !== '')?.trim() ?? '';
}

/**
 * The URLs of an item.
 * @param item - The item
 * @returns The non-empty URLs
 */
export function urlsOf(item: Item): string[] {
  const value = item.Fields.find(field => field.FieldKey === FieldKey.LoginUrl)?.Value;
  return (Array.isArray(value) ? value : [value]).filter((url): url is string => typeof url === 'string' && url.trim() !== '');
}

/**
 * The host (without `www.`) and registrable domain of a URL.
 */
export type UrlDomain = { host: string; root: string };

/**
 * The identities an item signs in with: its username and email address.
 * @param item - The item
 * @returns The normalized identities
 */
function identitiesOf(item: Item): string[] {
  return [firstValue(item, FieldKey.LoginUsername), firstValue(item, FieldKey.LoginEmail)].filter(Boolean).map(value => value.toLowerCase());
}

/**
 * What is compared of an item to find similar ones.
 */
type SimilarityProfile = {
  domains: UrlDomain[];
  siteLabels: Set<string>;
  name: string;
  nameWords: Set<string>;
  identities: string[];
  password: string;
};

/**
 * The similarity profile of an item.
 * @param item - The item
 * @param domainOf - The host and registrable domain of a URL, or null when it has none
 * @returns The profile
 */
function similarityProfileOf(item: Item, domainOf: (url: string) => UrlDomain | null): SimilarityProfile {
  const domains = urlsOf(item).map(domainOf).filter((domain): domain is UrlDomain => domain !== null);
  const name = (item.Name ?? '').toLowerCase();
  return {
    domains,
    siteLabels: new Set(domains.map(domain => domain.root.split('.')[0])),
    name: name.replace(/[^\p{L}\p{N}]/gu, ''),
    nameWords: new Set(name.split(/[^\p{L}\p{N}]+/u).filter(word => word.length >= 3)),
    identities: identitiesOf(item),
    password: firstValue(item, FieldKey.LoginPassword),
  };
}

/**
 * Whether two URLs point at the same site: the same host, or a subdomain and its parent domain; two different subdomains are separate sites.
 * @param a - One URL's domain
 * @param b - The other URL's domain
 * @returns Whether they match
 */
function sameSite(a: UrlDomain, b: UrlDomain): boolean {
  return a.host === b.host || (a.root === b.root && (a.host === a.root || b.host === b.root));
}

/**
 * How strongly two items point at the same site: 3 for the same site by URL, 2 for the same site name in a URL or item
 * name ("amazon.de" and "amazon.com", or "GitHub" and https://github.com), 0 otherwise.
 * @param a - One profile
 * @param b - The other profile
 * @returns The site score
 */
function siteScore(a: SimilarityProfile, b: SimilarityProfile): number {
  const pairs = a.domains.flatMap(x => b.domains.map(y => [x, y] as const));
  if (pairs.some(([x, y]) => sameSite(x, y))) {
    return 3;
  }
  // Different subdomains of one registrable domain are separate sites, even though their site name matches.
  if (pairs.some(([x, y]) => x.root === y.root)) {
    return 0;
  }
  const aNames = new Set([...a.siteLabels, ...a.nameWords, a.name].filter(Boolean));
  const bNames = new Set([...b.siteLabels, ...b.nameWords, b.name].filter(Boolean));
  const sameSiteName = [...a.siteLabels, a.name].some(key => key && bNames.has(key)) || [...b.siteLabels, b.name].some(key => key && aNames.has(key));
  return sameSiteName ? 2 : 0;
}

/**
 * Whether two identities are the same account: equal, or an email address and a username equal to its local part.
 * @param a - One identity
 * @param b - The other identity
 * @returns Whether they match
 */
function sameIdentity(a: string, b: string): boolean {
  if (a === b) {
    return true;
  }
  const [email, other] = a.includes('@') ? [a, b] : [b, a];
  return email.includes('@') && !other.includes('@') && email.split('@')[0] === other;
}

/**
 * How strongly two items point at the same account: 3 for a shared username or email address, 1 when either has
 * none (a 2FA code or passkey on its own), 0 when both have one and they differ (another account, never suggested).
 * @param a - One profile
 * @param b - The other profile
 * @returns The identity score
 */
function identityScore(a: SimilarityProfile, b: SimilarityProfile): number {
  if (a.identities.length === 0 || b.identities.length === 0) {
    return 1;
  }
  return a.identities.some(x => b.identities.some(y => sameIdentity(x, y))) ? 3 : 0;
}

/**
 * The candidates most likely to be the same account on the same site as `item`, best match first. Used to suggest
 * the item to merge with, and the item a new 2FA code belongs to.
 * @param item - The item to find similar ones for; it need not be stored
 * @param candidates - The items to pick from
 * @param domainOf - The host and registrable domain of a URL, or null when it has none
 * @param limit - The most suggestions to return
 * @returns The suggestions, without the item itself
 */
export function findSimilarItems<T extends Item>(item: Item, candidates: T[], domainOf: (url: string) => UrlDomain | null, limit = 5): T[] {
  const profile = similarityProfileOf(item, domainOf);
  const isIdentity = item.ItemType === ItemTypes.Identity;
  return candidates
    // An identity is only ever similar to another identity.
    .filter(candidate => (candidate as Item) !== item && (candidate.ItemType === ItemTypes.Identity) === isIdentity)
    .map(candidate => {
      const other = similarityProfileOf(candidate, domainOf);
      const site = siteScore(profile, other);
      const identity = identityScore(profile, other);
      if (site === 0 || identity === 0) {
        return { candidate, score: 0 };
      }
      const samePassword = profile.password !== '' && other.password === profile.password;
      const complements = (profile.password === '') !== (other.password === '') ? 1 : 0;
      return { candidate, score: site + identity + (samePassword ? 3 : 0) + complements };
    })
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || (a.candidate.Name ?? '').localeCompare(b.candidate.Name ?? ''))
    .slice(0, limit)
    .map(entry => entry.candidate);
}
