/**
 * The display name of the browser this build targets, such as "Chrome" or "Firefox".
 * @returns The browser name
 */
export function getBrowserName(): string {
  switch (import.meta.env.BROWSER) {
    case 'chrome':
      return 'Chrome';
    case 'edge':
      return 'Edge';
    case 'firefox':
      return 'Firefox';
    case 'safari':
      return 'Safari';
    default:
      return import.meta.env.BROWSER;
  }
}
