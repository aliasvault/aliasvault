import type { WebApiService } from './WebApiService';
import type { PublicStatusResponse } from '@aliasvault/models/webapi';

/** Default public status values assumed by the app when the API does not answer, or is too old to send them. */
export const DEFAULT_PUBLIC_STATUS: PublicStatusResponse = { publicRegistrationEnabled: true, maxUploadSizeMb: 10 };

/**
 * Fetch the server settings that apply to every client. Null when the request fails (including pre-0.33.0 servers).
 * @param api - the API client
 */
export async function fetchPublicStatus(api: Pick<WebApiService, 'rawFetch'>): Promise<PublicStatusResponse | null> {
  try {
    const response = await api.rawFetch('status/public', { method: 'GET' });
    if (!response.ok) {
      return null;
    }
    return { ...DEFAULT_PUBLIC_STATUS, ...await response.json() as Partial<PublicStatusResponse> };
  } catch {
    return null;
  }
}
