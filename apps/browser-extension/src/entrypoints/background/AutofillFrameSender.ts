/**
 * The frame an autofill message for an item that is not tied to a website (card, identity) came from, as reported by the browser.
 */
export type AutofillFrameSender = {
  tabId?: number;
  frameId: number;
  frameUrl: string | null;
  tabUrl: string | null;
};

/**
 * The URL of a frame such an item may be filled into: https, or a loopback host for local development.
 */
export function secureFrameUrl(frameUrl: string | null): URL | null {
  try {
    const url = frameUrl ? new URL(frameUrl) : null;
    const isLoopback = url !== null && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
    return url && (url.protocol === 'https:' || isLoopback) ? url : null;
  } catch {
    return null;
  }
}

/**
 * The host of a URL, or '' when it does not parse.
 */
export function hostOf(url: string | null): string {
  try {
    return url ? new URL(url).hostname : '';
  } catch {
    return '';
  }
}
