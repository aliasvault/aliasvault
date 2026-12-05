import { JSDOM } from 'jsdom';

/**
 * Creates a test document with the specified title and URL.
 */
export const createTestDocument = (title: string, url: string) : { document: Document, location: Location } => {
  const document = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window.document;
  document.title = title;

  const parsed = new URL(url);
  const location = {
    href: url,
    origin: parsed.origin,
    protocol: parsed.protocol,
    host: parsed.host,
    hostname: parsed.hostname,
    port: parsed.port,
    pathname: parsed.pathname,
    search: parsed.search,
    hash: parsed.hash,
    ancestorOrigins: {} as DOMStringList,
  } as Location;

  return { document, location };
};
