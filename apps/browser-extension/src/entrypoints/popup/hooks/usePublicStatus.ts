import { DEFAULT_PUBLIC_STATUS, fetchPublicStatus } from '@aliasvault/client/api/PublicStatusService';
import { useEffect, useState } from 'react';

import { useWebApi } from '@/entrypoints/popup/context/WebApiContext';

import { useMinDurationLoading } from '@/hooks/useMinDurationLoading';

import type { PublicStatusResponse } from '@aliasvault/models/webapi';

/** How long the loader shows at least, so a fast answer does not flicker. */
const MIN_LOADER_MS = 200;

/**
 * The server settings of the login page, asked on every mount because the user can switch servers in between;
 * `status` is final once `isLoading` is false.
 */
export const usePublicStatus = (): { status: PublicStatusResponse; isLoading: boolean } => {
  const webApi = useWebApi();
  const [status, setStatus] = useState(DEFAULT_PUBLIC_STATUS);
  const [isLoading, setIsLoading] = useMinDurationLoading(true, MIN_LOADER_MS);

  useEffect(() => {
    void fetchPublicStatus(webApi).then((result) => {
      setStatus(result ?? DEFAULT_PUBLIC_STATUS);
      setIsLoading(false);
    });
  }, [webApi, setIsLoading]);

  return { status, isLoading };
};
