/**
 * Link detection in field values.
 */

/** Part of text with the URL to open for it (if any). */
export type TextPart = {
  text: string;
  href?: string;
};

/** An http(s) URL, or a host starting with `www.`, up to whitespace or a character that ends an address. */
const LINK_PATTERN = /(?:https?:\/\/|www\.[a-z0-9-]+\.)[^\s<>"]+/gi;

/** Punctuation that ends a sentence rather than the link before it. */
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

/**
 * The address a link opens: `www.` hosts as https, anything that does not parse as an http(s) URL as none.
 * @param link - the detected link text
 * @returns The address, or null when it is not one
 */
function toHref(link: string): string | null {
  const href = /^https?:\/\//i.test(link) ? link : `https://${link}`;
  try {
    const url = new URL(href);
    return url.protocol === 'http:' || url.protocol === 'https:' ? href : null;
  } catch {
    return null;
  }
}

/**
 * Split text into plain runs and links.
 * @param text - the text to split
 * @returns The runs in order; joined, their text is the input
 */
export function splitTextLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let plainStart = 0;

  for (const match of text.matchAll(LINK_PATTERN)) {
    const link = match[0].replace(TRAILING_PUNCTUATION, '');
    const href = toHref(link);
    if (!href) {
      continue;
    }
    if (match.index > plainStart) {
      parts.push({ text: text.slice(plainStart, match.index) });
    }
    parts.push({ text: link, href });
    plainStart = match.index + link.length;
  }

  if (plainStart < text.length) {
    parts.push({ text: text.slice(plainStart) });
  }

  return parts;
}

/**
 * The address to open when the whole value (ignoring surrounding whitespace) is a single link.
 * @param value - the field value
 * @returns The address, or null when the value is not just a link
 */
export function getLinkHref(value: string | null | undefined): string | null {
  const parts = splitTextLinks(value?.trim() ?? '');
  return parts.length === 1 ? parts[0].href ?? null : null;
}
