import { logExpected } from '@/utils/Diagnostics';

import { CombinedStopWords } from './ServiceNameStopWords';

/**
 * Utility for detecting service name and URL information
 * Shared between content script and popup dashboard
 */
export class ServiceDetectionUtility {
  /**
   * Check if a URL points to an actual website (http/https). Browser-internal pages such as
   * new tab, settings and extension pages (chrome://, about:, edge://, moz-extension:// etc.)
   * are not websites and should not be used for service detection.
   */
  public static isWebsiteUrl(rawUrl: string): boolean {
    try {
      const url = new URL(rawUrl);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }

  /**
   * Sanitize a raw URL down to its origin (scheme + host + port), stripping the
   * path, query string and fragment.
   */
  public static sanitizeUrl(rawUrl: string): string {
    try {
      const url = new URL(rawUrl);
      // Only include http/https URLs
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return '';
      }
      return url.origin;
    } catch (error) {
      logExpected('[ServiceDetection] The URL could not be parsed', error);
      return '';
    }
  }

  /**
   * Get suggested service names from the page title and URL.
   * Returns an array with two suggestions: the primary name and the domain name as an alternative.
   */
  public static getSuggestedServiceName(document: Document, location: Location): string[] {
    const title = document.title;
    const maxWords = 4;
    const maxLength = 50;

    /**
     * We apply a limit to the length and word count of the title to prevent
     * the service name from being too long or containing too many words which
     * is not likely to be a good service name.
     */
    const validLength = (text: string): boolean => {
      const validLength = text.length >= 3 && text.length <= maxLength;
      const validWordCount = text.split(/[\s|\-—/\\]+/).length <= maxWords;
      return validLength && validWordCount;
    };

    /**
     * Filter out common words from prefix/suffix until no more matches found
     */
    const getMeaningfulTitleParts = (title: string): string[] => {
      const words = title.toLowerCase().split(' ').map(word => word.toLowerCase());

      // Strip stopwords from start until no more matches
      let startIndex = 0;
      while (startIndex < words.length && CombinedStopWords.has(words[startIndex].toLowerCase())) {
        startIndex++;
      }

      // Strip stopwords from end until no more matches
      let endIndex = words.length - 1;
      while (endIndex > startIndex && CombinedStopWords.has(words[endIndex].toLowerCase())) {
        endIndex--;
      }

      // Return remaining words
      return words.slice(startIndex, endIndex + 1);
    };

    /**
     * Get original case version of meaningful words
     */
    const getOriginalCase = (text: string, meaningfulParts: string[]): string => {
      return text
        .split(/[\s|]+/)
        .filter(word => meaningfulParts.includes(word.toLowerCase()))
        .join(' ');
    };

    // Domain name suggestion (always included as fallback or first suggestion)
    const domainSuggestion = location.hostname.replace(/^www\./, '');

    // First try to extract meaningful parts based on the divider
    const dividerRegex = /[|\-—/\\:]/;
    const dividerMatch = dividerRegex.exec(title);
    if (dividerMatch) {
      const dividerIndex = dividerMatch.index;
      const beforeDivider = title.substring(0, dividerIndex).trim();
      const afterDivider = title.substring(dividerIndex + 1).trim();

      // Count meaningful words on each side
      const beforeWords = getMeaningfulTitleParts(beforeDivider);
      const afterWords = getMeaningfulTitleParts(afterDivider);

      // Get both parts in original case
      const beforePart = getOriginalCase(beforeDivider, beforeWords);
      const afterPart = getOriginalCase(afterDivider, afterWords);

      // Check if both parts are valid
      const beforeValid = validLength(beforePart);
      const afterValid = validLength(afterPart);

      // If both parts are valid, return both as suggestions
      if (beforeValid && afterValid) {
        return [beforePart, afterPart, domainSuggestion];
      }

      // If only one part is valid, return it
      if (beforeValid) {
        return [beforePart, domainSuggestion];
      }
      if (afterValid) {
        return [afterPart, domainSuggestion];
      }
    }

    // If no meaningful parts found after divider, try the full title
    const meaningfulParts = getMeaningfulTitleParts(title);
    const serviceName = getOriginalCase(title, meaningfulParts);
    if (validLength(serviceName)) {
      return [serviceName, domainSuggestion];
    }

    // Fall back to domain name
    return [domainSuggestion];
  }

  /**
   * Get service information from the current page
   */
  public static getServiceInfo(document: Document, location: Location): ServiceInfo {
    const suggestedNames = this.getSuggestedServiceName(document, location);

    // Get the current URL
    const currentUrl = location.href;

    // Process the URL to extract service URL (origin only)
    const serviceUrl = this.sanitizeUrl(currentUrl);

    return {
      suggestedNames,
      currentUrl,
      serviceUrl,
      domain: location.hostname.replace(/^www\./, '')
    };
  }

  /**
   * Get service information from tab data (for use in popup dashboard)
   */
  public static getServiceInfoFromTab(tabUrl: string, tabTitle?: string): ServiceInfo {
    // Skip browser-internal pages (new tab, settings, extension pages) as they are not services.
    if (!this.isWebsiteUrl(tabUrl)) {
      return {
        suggestedNames: [],
        currentUrl: '',
        serviceUrl: '',
        domain: ''
      };
    }

    try {
      const url = new URL(tabUrl);
      const location = {
        href: tabUrl,
        hostname: url.hostname,
        protocol: url.protocol,
        pathname: url.pathname,
        origin: url.origin
      } as Location;

      // Create a minimal document object for service name detection
      const mockDocument = {
        title: tabTitle || url.hostname
      } as Document;

      const suggestedNames = this.getSuggestedServiceName(mockDocument, location);

      // Get service URL (origin only)
      const serviceUrl = this.sanitizeUrl(tabUrl);

      return {
        suggestedNames,
        currentUrl: tabUrl,
        serviceUrl,
        domain: url.hostname.replace(/^www\./, '')
      };
    } catch (error) {
      logExpected('[ServiceDetection] The tab URL could not be parsed, falling back to hostname detection', error);
      // Fallback to basic hostname detection
      const domain = tabUrl.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
      return {
        suggestedNames: [domain],
        currentUrl: tabUrl,
        serviceUrl: tabUrl,
        domain
      };
    }
  }

  /**
   * Get encoded service information suitable for URL parameters
   */
  public static getEncodedServiceInfo(document: Document, location: Location): EncodedServiceInfo {
    const serviceInfo = this.getServiceInfo(document, location);

    return {
      serviceName: serviceInfo.suggestedNames.length > 0 ? encodeURIComponent(serviceInfo.suggestedNames[0]) : '',
      serviceUrl: serviceInfo.serviceUrl ? encodeURIComponent(serviceInfo.serviceUrl) : '',
      currentUrl: encodeURIComponent(serviceInfo.currentUrl),
      domain: encodeURIComponent(serviceInfo.domain)
    };
  }

  /**
   * Get encoded service information from tab data
   */
  public static getEncodedServiceInfoFromTab(tabUrl: string, tabTitle?: string): EncodedServiceInfo {
    const serviceInfo = this.getServiceInfoFromTab(tabUrl, tabTitle);

    return {
      serviceName: serviceInfo.suggestedNames.length > 0 ? encodeURIComponent(serviceInfo.suggestedNames[0]) : '',
      serviceUrl: serviceInfo.serviceUrl ? encodeURIComponent(serviceInfo.serviceUrl) : '',
      currentUrl: encodeURIComponent(serviceInfo.currentUrl),
      domain: encodeURIComponent(serviceInfo.domain)
    };
  }
}

/**
 * Service information interface
 */
export type ServiceInfo = {
  /** Array of suggested service names */
  suggestedNames: string[];
  /** Current page URL */
  currentUrl: string;
  /** Service URL (origin only: scheme + host + port) */
  serviceUrl: string;
  /** Domain name without www prefix */
  domain: string;
}

/**
 * Encoded service information interface
 */
export type EncodedServiceInfo = {
  /** URL-encoded primary service name */
  serviceName: string;
  /** URL-encoded service URL */
  serviceUrl: string;
  /** URL-encoded current page URL */
  currentUrl: string;
  /** URL-encoded domain */
  domain: string;
}
