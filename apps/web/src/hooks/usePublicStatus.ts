import { DEFAULT_PUBLIC_STATUS, fetchPublicStatus } from '@aliasvault/client/api/PublicStatusService';
import { useEffect, useState } from 'react';

import { useWebApi } from '@/context/WebApiContext';
import { useMinDurationLoading } from '@/hooks/useMinDurationLoading';

import type { PublicStatusResponse } from '@aliasvault/models/webapi';

/** How long the loader shows at least, so a fast answer does not flicker. */
const MIN_LOADER_MS = 200;

/** The answer of this page load, so moving between the logged out pages asks the server once. */
let loadedStatus: PublicStatusResponse | null = null;

/**
 * The server settings of the logged out pages; `status` is final once `isLoading` is false.
 */
export const usePublicStatus = (): { status: PublicStatusResponse; isLoading: boolean } => {
  const webApi = useWebApi();
  const [status, setStatus] = useState(loadedStatus ?? DEFAULT_PUBLIC_STATUS);
  const [isLoading, setIsLoading] = useMinDurationLoading(loadedStatus === null, MIN_LOADER_MS);

  useEffect(() => {
    if (loadedStatus) {
      return;
    }
    void fetchPublicStatus(webApi).then((result) => {
      loadedStatus = result;
      setStatus(result ?? DEFAULT_PUBLIC_STATUS);
      setIsLoading(false);
    });
  }, [webApi, setIsLoading]);

  return { status, isLoading };
};
