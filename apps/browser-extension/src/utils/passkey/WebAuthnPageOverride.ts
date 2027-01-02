/**
 * Overrides the page's navigator.credentials API; runs in the page's main world.
 * Other entrypoints: webauthn.ts (Firefox, Safari) and webauthn-main.content.ts (Chrome, Edge).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import type {
  WebAuthnAvailabilityResponseDetail,
  WebAuthnCreateEventDetail,
  WebAuthnGetEventDetail,
  WebAuthnCreateResponseDetail,
  WebAuthnGetResponseDetail,
  ProviderCreateCredential,
  ProviderGetCredential,
  ProviderPrfOutput
} from '@/utils/passkey/WebAuthnTypes';

/**
 * Install the navigator.credentials override in the current page (main world).
 */
export function installWebAuthnOverride(): void {
  // Only run once
  if ((window as any).__aliasVaultWebAuthnIntercepted) {
    return;
  }
  (window as any).__aliasVaultWebAuthnIntercepted = true;

  /*
   * Check if navigator.credentials API is available
   * Some pages (iframes, non-secure contexts, older browsers) may not have this API
   */
  if (!navigator.credentials || !navigator.credentials.create || !navigator.credentials.get) {
    return;
  }

  // Get the original implementations from the reservation script or bind directly
  const queue = (window as any).__aliasVaultWebAuthnQueue;
  const originalCreate = queue?.originalCreate || navigator.credentials.create.bind(navigator.credentials);
  const originalGet = queue?.originalGet || navigator.credentials.get.bind(navigator.credentials);
  const pendingQueue = queue?.pendingQueue || [];

  /**
   * Helper to convert ArrayBuffer to base64
   */
  function bufferToBase64(buffer: ArrayBuffer | ArrayBufferView): string {
    const bytes = buffer instanceof ArrayBuffer
      ? new Uint8Array(buffer)
      : new Uint8Array(buffer.buffer, (buffer as any).byteOffset, (buffer as any).byteLength);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  /**
   * Helper to convert ArrayBuffer to base64
   */
  function base64ToBuffer(base64: string): ArrayBuffer {
    // Handle both base64 and base64url formats
    const base64Standard = base64.replace(/-/g, '+').replace(/_/g, '/');
    // Add padding if needed
    const padded = base64Standard + '==='.slice((base64Standard.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  /**
   * Ask the content script whether AliasVault handles passkeys on this page; false when it does not answer in time.
   */
  function isProviderEnabled(): Promise<boolean> {
    return new Promise((resolve) => {
      const requestId = Math.random().toString(36).substr(2, 9);

      /**
       * Stop listening and return the answer.
       */
      const finish = (enabled: boolean): void => {
        clearTimeout(timeout);
        window.removeEventListener('aliasvault:webauthn:availability:response', handler as EventListener);
        resolve(enabled);
      };

      /**
       * Handles the response event from the content script.
       */
      const handler = (e: CustomEvent<WebAuthnAvailabilityResponseDetail>): void => {
        if (e.detail.requestId === requestId) {
          finish(e.detail.enabled);
        }
      };

      const timeout = setTimeout(() => finish(false), 3000);
      window.addEventListener('aliasvault:webauthn:availability:response', handler as EventListener);
      window.dispatchEvent(new CustomEvent('aliasvault:webauthn:availability', { detail: { requestId } }));
    });
  }

  /**
   * Report a platform authenticator when AliasVault handles passkeys. On devices without one (e.g. Ubuntu Desktop),
   * sites such as Google otherwise show a "device does not support passkeys" error before they call credentials.create.
   */
  function overrideAvailabilityChecks(): void {
    const credentialClass = (window as any).PublicKeyCredential;
    const originalIsAvailable = credentialClass?.isUserVerifyingPlatformAuthenticatorAvailable?.bind(credentialClass);
    const originalGetCapabilities = credentialClass?.getClientCapabilities?.bind(credentialClass);

    if (originalIsAvailable) {
      /**
       * Override isUserVerifyingPlatformAuthenticatorAvailable (monkey patch)
       */
      credentialClass.isUserVerifyingPlatformAuthenticatorAvailable = async (): Promise<boolean> => {
        return await originalIsAvailable() || await isProviderEnabled();
      };
    }

    if (originalGetCapabilities) {
      /**
       * Override getClientCapabilities (monkey patch)
       */
      credentialClass.getClientCapabilities = async (): Promise<Record<string, boolean>> => {
        const capabilities = await originalGetCapabilities();
        if (capabilities.userVerifyingPlatformAuthenticator && capabilities.passkeyPlatformAuthenticator) {
          return capabilities;
        }
        return await isProviderEnabled()
          ? { ...capabilities, userVerifyingPlatformAuthenticator: true, passkeyPlatformAuthenticator: true }
          : capabilities;
      };
    }
  }

  overrideAvailabilityChecks();

  /**
   * Helper to convert ArrayBuffer to base64url
   */
  function bufferToBase64Url(buffer: ArrayBuffer): string {
    return bufferToBase64(buffer).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  /**
   * Copy the extensions of a request with the PRF salts as base64.
   */
  function serializeExtensions(extensions?: AuthenticationExtensionsClientInputs): any {
    if (!extensions) {
      return undefined;
    }

    const serialized: any = { ...extensions };
    if (serialized.prf?.eval) {
      const prfEval: any = { first: bufferToBase64(serialized.prf.eval.first) };
      if (serialized.prf.eval.second) {
        prfEval.second = bufferToBase64(serialized.prf.eval.second);
      }
      serialized.prf = { eval: prfEval };
    }
    return serialized;
  }

  /**
   * Define enumerable properties on an object, which also works for names its prototype has as read-only getters.
   */
  function defineProperties<T extends object>(target: T, values: Record<string, unknown>): T {
    for (const [key, value] of Object.entries(values)) {
      Object.defineProperty(target, key, { value, writable: typeof value === 'function', enumerable: true, configurable: true });
    }
    return target;
  }

  /**
   * Build the PublicKeyCredential for the page. `responseJson` is the response as the page reads it through toJSON().
   */
  function buildCredential(
    id: string,
    rawId: string,
    response: object,
    responseJson: object,
    prf?: ProviderPrfOutput,
    credProps?: { rk: boolean }
  ): Credential {
    /**
     * The extension results, with the PRF outputs converted by `convert`.
     */
    const extensionResults = (convert: (base64: string) => unknown): any => {
      const extensions: any = {};
      if (credProps) {
        extensions.credProps = credProps;
      }
      if (prf) {
        extensions.prf = { ...prf };
        if (prf.results) {
          extensions.prf.results = { first: convert(prf.results.first) };
          if (prf.results.second) {
            extensions.prf.results.second = convert(prf.results.second);
          }
        }
      }
      return extensions;
    };

    const credential = defineProperties(Object.create(PublicKeyCredential.prototype), {
      id,
      rawId: base64ToBuffer(rawId),
      type: 'public-key',
      authenticatorAttachment: 'cross-platform',
      response,
      /**
       * getClientExtensionResults
       */
      getClientExtensionResults: () => extensionResults(base64ToBuffer),
      /**
       * The native toJSON() throws on an object that the browser did not create itself.
       */
      toJSON: () => ({
        id,
        rawId,
        type: 'public-key',
        authenticatorAttachment: 'cross-platform',
        response: responseJson,
        clientExtensionResults: extensionResults((base64) => bufferToBase64Url(base64ToBuffer(base64)))
      })
    });

    // Ensure the credential is recognized as a PublicKeyCredential instance
    Object.defineProperty(credential, Symbol.toStringTag, { value: 'PublicKeyCredential', configurable: true });
    return credential;
  }

  /**
   * Build the credential for credentials.create.
   */
  function buildCreateCredential(cred: ProviderCreateCredential, extensions?: AuthenticationExtensionsClientInputs): Credential {
    const { clientDataJSON, attestationObject, authenticatorData, publicKey, publicKeyAlgorithm } = cred;
    // Hybrid lets a browser without AliasVault offer the passkey on a phone that has it.
    const transports = ['internal', 'hybrid'];
    const response = defineProperties(Object.create(AuthenticatorAttestationResponse.prototype), {
      clientDataJSON: base64ToBuffer(clientDataJSON),
      attestationObject: base64ToBuffer(attestationObject),
      /**
       * getTransports
       */
      getTransports: () => [...transports],
      /**
       * getAuthenticatorData
       */
      getAuthenticatorData: () => base64ToBuffer(authenticatorData),
      /**
       * getPublicKey
       */
      getPublicKey: () => base64ToBuffer(publicKey),
      /**
       * getPublicKeyAlgorithm
       */
      getPublicKeyAlgorithm: () => publicKeyAlgorithm
    });

    // Every AliasVault passkey is discoverable, so a site that asks for credProps gets rk: true.
    const credProps = extensions?.credProps ? { rk: true } : undefined;
    const responseJson = { clientDataJSON, attestationObject, authenticatorData, publicKey, publicKeyAlgorithm, transports };
    return buildCredential(cred.id, cred.rawId, response, responseJson, cred.extensions?.prf, credProps);
  }

  /**
   * Build the credential for credentials.get.
   */
  function buildGetCredential(cred: ProviderGetCredential): Credential {
    const { clientDataJSON, authenticatorData, signature, userHandle } = cred;
    const response = defineProperties(Object.create(AuthenticatorAssertionResponse.prototype), {
      clientDataJSON: base64ToBuffer(clientDataJSON),
      authenticatorData: base64ToBuffer(authenticatorData),
      signature: base64ToBuffer(signature),
      userHandle: userHandle ? base64ToBuffer(userHandle) : null
    });

    const responseJson: any = { clientDataJSON, authenticatorData, signature };
    if (userHandle) {
      responseJson.userHandle = userHandle;
    }
    return buildCredential(cred.id, cred.rawId, response, responseJson, cred.prfResults && { results: cred.prfResults });
  }

  /**
   * Keep the time limit of a site between 30 seconds and 10 minutes, so the user has a fair chance to answer.
   */
  function limitUserTimeout(siteTimeout: number): number {
    return Math.min(Math.max(siteTimeout, 30000), 600000);
  }

  /**
   * Ask AliasVault to create a passkey. Returns null when the browser should handle the request instead.
   */
  function createWithAliasVault(detail: WebAuthnCreateEventDetail, abortSignal?: AbortSignal | null): Promise<ProviderCreateCredential | null> {
    return new Promise((resolve, reject) => {
      if (abortSignal?.aborted) {
        reject(new DOMException('The operation was aborted.', 'AbortError'));
        return;
      }

      // The browser takes over when AliasVault does not pick up the request within 30 seconds.
      let timeout = setTimeout(onTimeout, 30000);

      /**
       * Stop listening for an answer.
       */
      function cleanup(): void {
        clearTimeout(timeout);
        window.removeEventListener('aliasvault:webauthn:received', onReceived as EventListener);
        window.removeEventListener('aliasvault:webauthn:create:response', onResponse as EventListener);
        abortSignal?.removeEventListener('abort', onAbort);
      }

      /**
       * Let the browser handle the request.
       */
      function onTimeout(): void {
        cleanup();
        resolve(null);
      }

      /**
       * AliasVault picked up the request: stop the timer that would open the browser's own passkey prompt and start the time limit of the site.
       */
      function onReceived(e: CustomEvent<{ requestId: string }>): void {
        if (e.detail.requestId !== detail.requestId) {
          return;
        }

        clearTimeout(timeout);
        if (detail.publicKey.timeout) {
          timeout = setTimeout(onUserTimeout, limitUserTimeout(detail.publicKey.timeout));
        }
      }

      /**
       * The user did not answer within the time limit of the site: close the passkey window.
       */
      function onUserTimeout(): void {
        cleanup();
        window.dispatchEvent(new CustomEvent('aliasvault:webauthn:abort', { detail: { requestId: detail.requestId } }));
        reject(new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError'));
      }

      /**
       * The page aborted the request.
       */
      function onAbort(): void {
        cleanup();
        window.dispatchEvent(new CustomEvent('aliasvault:webauthn:abort', { detail: { requestId: detail.requestId } }));
        reject(new DOMException('The operation was aborted.', 'AbortError'));
      }

      /**
       * AliasVault answered the request.
       */
      function onResponse(e: CustomEvent<WebAuthnCreateResponseDetail>): void {
        if (e.detail.requestId !== detail.requestId) {
          return;
        }

        cleanup();

        if (e.detail.fallback) {
          resolve(null);
        } else if (e.detail.error) {
          reject(new DOMException(e.detail.error, 'NotAllowedError'));
        } else if (e.detail.credential) {
          resolve(e.detail.credential);
        } else {
          // Cancelled: reject explicitly, as a null result reads as "no credential support" to most sites.
          reject(new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError'));
        }
      }

      // Listen before dispatching, as the content script can answer synchronously.
      window.addEventListener('aliasvault:webauthn:received', onReceived as EventListener);
      window.addEventListener('aliasvault:webauthn:create:response', onResponse as EventListener);
      abortSignal?.addEventListener('abort', onAbort);
      window.dispatchEvent(new CustomEvent('aliasvault:webauthn:create', { detail }));
    });
  }

  /**
   * Ask AliasVault to sign in with a passkey. Returns null when the browser should handle the request instead.
   */
  function getWithAliasVault(detail: WebAuthnGetEventDetail, abortSignal?: AbortSignal | null): Promise<ProviderGetCredential | null> {
    return new Promise((resolve, reject) => {
      if (abortSignal?.aborted) {
        reject(new DOMException('The operation was aborted.', 'AbortError'));
        return;
      }

      // The browser takes over when AliasVault does not pick up the request within 30 seconds. A conditional request has no time limit.
      let timeout: ReturnType<typeof setTimeout> | undefined;
      if (detail.mediation !== 'conditional') {
        timeout = setTimeout(onTimeout, 30000);
      }

      /**
       * Stop listening for an answer.
       */
      function cleanup(): void {
        clearTimeout(timeout);
        window.removeEventListener('aliasvault:webauthn:received', onReceived as EventListener);
        window.removeEventListener('aliasvault:webauthn:get:response', onResponse as EventListener);
        abortSignal?.removeEventListener('abort', onAbort);
      }

      /**
       * Let the browser handle the request.
       */
      function onTimeout(): void {
        cleanup();
        resolve(null);
      }

      /**
       * AliasVault picked up the request: stop the timer that would open the browser's own passkey prompt and start the time limit of the site.
       */
      function onReceived(e: CustomEvent<{ requestId: string }>): void {
        if (e.detail.requestId !== detail.requestId) {
          return;
        }

        clearTimeout(timeout);
        if (detail.publicKey.timeout) {
          timeout = setTimeout(onUserTimeout, limitUserTimeout(detail.publicKey.timeout));
        }
      }

      /**
       * The user did not answer within the time limit of the site: close the passkey window.
       */
      function onUserTimeout(): void {
        cleanup();
        window.dispatchEvent(new CustomEvent('aliasvault:webauthn:abort', { detail: { requestId: detail.requestId } }));
        reject(new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError'));
      }

      /**
       * The page aborted the request.
       */
      function onAbort(): void {
        cleanup();
        window.dispatchEvent(new CustomEvent('aliasvault:webauthn:abort', { detail: { requestId: detail.requestId } }));
        reject(new DOMException('The operation was aborted.', 'AbortError'));
      }

      /**
       * AliasVault answered the request.
       */
      function onResponse(e: CustomEvent<WebAuthnGetResponseDetail>): void {
        if (e.detail.requestId !== detail.requestId) {
          return;
        }

        cleanup();

        if (e.detail.fallback) {
          resolve(null);
        } else if (e.detail.error) {
          reject(new DOMException(e.detail.error, 'NotAllowedError'));
        } else if (e.detail.credential) {
          resolve(e.detail.credential);
        } else {
          // Cancelled: reject explicitly, as a null result reads as "no credential support" to most sites.
          reject(new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError'));
        }
      }

      // Listen before dispatching, as the content script can answer synchronously.
      window.addEventListener('aliasvault:webauthn:received', onReceived as EventListener);
      window.addEventListener('aliasvault:webauthn:get:response', onResponse as EventListener);
      abortSignal?.addEventListener('abort', onAbort);
      window.dispatchEvent(new CustomEvent('aliasvault:webauthn:get', { detail }));
    });
  }

  /**
   * Override credentials.create (monkey patch)
   */
  navigator.credentials.create = async function(options?: CredentialCreationOptions) : Promise<Credential | null> {
    if (!options?.publicKey) {
      return originalCreate(options);
    }

    const { publicKey } = options;
    const detail: WebAuthnCreateEventDetail = {
      requestId: Math.random().toString(36).substr(2, 9),
      publicKey: {
        ...publicKey,
        challenge: bufferToBase64(publicKey.challenge),
        user: {
          ...publicKey.user,
          id: bufferToBase64(publicKey.user.id)
        },
        excludeCredentials: publicKey.excludeCredentials?.map(cred => ({
          ...cred,
          id: bufferToBase64(cred.id)
        })),
        extensions: serializeExtensions(publicKey.extensions)
      },
      origin: window.location.origin
    };

    const credential = await createWithAliasVault(detail, options.signal);
    return credential ? buildCreateCredential(credential, publicKey.extensions) : originalCreate(options);
  };

  /**
   * Override credentials.get (monkey patch)
   */
  navigator.credentials.get = async function(options?: CredentialRequestOptions) : Promise<Credential | null> {
    if (!options?.publicKey) {
      return originalGet(options);
    }

    const { publicKey } = options;
    const detail: WebAuthnGetEventDetail = {
      requestId: Math.random().toString(36).substr(2, 9),
      publicKey: {
        ...publicKey,
        challenge: bufferToBase64(publicKey.challenge),
        allowCredentials: publicKey.allowCredentials?.map(cred => ({
          ...cred,
          id: bufferToBase64(cred.id)
        })),
        extensions: serializeExtensions(publicKey.extensions)
      },
      origin: window.location.origin,
      mediation: options.mediation
    };

    const credential = await getWithAliasVault(detail, options.signal);
    return credential ? buildGetCredential(credential) : originalGet(options);
  };

  /*
   * Store references to our override functions so we can re-apply them if needed.
   * We need to capture these before any potential overwrites.
   */
  const getOverrideRef = navigator.credentials.get;
  const createOverrideRef = navigator.credentials.create;

  // Add markers to our functions for easier verification
  (getOverrideRef as any).__aliasVaultPatched = true;
  (createOverrideRef as any).__aliasVaultPatched = true;

  /**
   * Apply or re-apply the monkey patches
   */
  const applyPatches = (): void => {
    const currentGet = navigator.credentials.get;
    const currentCreate = navigator.credentials.create;

    // Re-apply get if it's missing our marker
    if (!(currentGet as any).__aliasVaultPatched) {
      console.debug('[AliasVault] Re-applying credentials.get patch');
      navigator.credentials.get = getOverrideRef;
    }

    // Re-apply create if it's missing our marker
    if (!(currentCreate as any).__aliasVaultPatched) {
      console.debug('[AliasVault] Re-applying credentials.create patch');
      navigator.credentials.create = createOverrideRef;
    }
  };

  /**
   * Verification function to check if monkey patches are still in place
   * @returns True if patches are verified, false otherwise
   */
  const verifyPatches = (): boolean => {
    const get = navigator.credentials.get;
    const create = navigator.credentials.create;

    // Check for our marker
    if (!(get as any).__aliasVaultPatched || !(create as any).__aliasVaultPatched) {
      console.debug('[AliasVault] WebAuthn patch markers missing', {
        hasGetMarker: !!(get as any).__aliasVaultPatched,
        hasCreateMarker: !!(create as any).__aliasVaultPatched
      });
      return false;
    }

    return true;
  };

  // Verify immediately
  if (!verifyPatches()) {
    console.debug('[AliasVault] WebAuthn initial patch markers missing - re-applying patches');
    applyPatches();
  }

  // Periodic verification for first 5 seconds (catches if something overwrites us)
  let checkCount = 0;
  const verifyInterval = setInterval(() => {
    checkCount++;
    if (!verifyPatches()) {
      console.debug('[AliasVault] WebAuthn periodic patch markers missing - re-applying patches');
      applyPatches();
    }

    if (checkCount >= 10) {
      clearInterval(verifyInterval);
    }
  }, 500);

  /*
   * Process any queued requests from the reservation script.
   * This handles the case where the page called navigator.credentials
   * before our full implementation finished loading.
   */
  if (pendingQueue.length > 0) {
    pendingQueue.forEach((request: any) => {
      if (request.type === 'create') {
        navigator.credentials.create(request.options)
          .then(request.resolve)
          .catch(request.reject);
      } else if (request.type === 'get') {
        navigator.credentials.get(request.options)
          .then(request.resolve)
          .catch(request.reject);
      }
    });
    // Clear the queue
    pendingQueue.length = 0;
  }

  // Clean up the reservation script globals
  delete (window as any).__aliasVaultWebAuthnQueue;
  delete (window as any).__aliasVaultWebAuthnReserved;
}
