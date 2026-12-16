import type { WebApiService } from './WebApiService';
import type { PublicStatusResponse } from '@aliasvault/models/webapi';

/** Default public status values assumed by the app when the API does not answer. */
export const DEFAULT_PUBLIC_STATUS: PublicStatusResponse = { passkeysAvailable: false, publicRegistrationEnabled: true };

/**
 * Fetch the server settings a login page needs. Null when the request fails (including pre-0.33.0 servers).
 * @param api - the API client
 */
export async function fetchPublicStatus(api: Pick<WebApiService, 'rawFetch'>): Promise<PublicStatusResponse | null> {
  try {
    const response = await api.rawFetch('Status/public', { method: 'GET' });
    if (!response.ok) {
      return null;
    }
    return { ...DEFAULT_PUBLIC_STATUS, ...await response.json() as Partial<PublicStatusResponse> };
  } catch {
    return null;
  }
}
