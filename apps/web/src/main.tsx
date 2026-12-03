import '@/platform/ClientServices';

import { getPlatform } from '@aliasvault/client/platform';
import ReactDOM from 'react-dom/client';

import App from '@/App';
import { loadAppConfig } from '@/config/AppConfig';
import { AuthProvider } from '@/context/AuthContext';
import { CapabilityProvider } from '@/context/CapabilityContext';
import { ConfirmModalProvider } from '@/context/ConfirmModalContext';
import { DbProvider } from '@/context/DbContext';
import { DisplayFormatProvider } from '@/context/DisplayFormatContext';
import { LoadingProvider } from '@/context/LoadingContext';
import { NotificationProvider } from '@/context/NotificationContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { WebApiProvider } from '@/context/WebApiContext';
import { initI18n } from '@/i18n/i18n';
import { cleanUpLegacyStorage } from '@/utils/LegacyStorageCleanup';

/**
 * Render the application.
 */
const renderApp = (): void => {
  const root = ReactDOM.createRoot(document.getElementById('app') as HTMLElement);
  root.render(
    <ThemeProvider>
      <NotificationProvider>
        <DbProvider>
          <WebApiProvider>
            <AuthProvider>
              <LoadingProvider>
                <ConfirmModalProvider>
                  <CapabilityProvider>
                    <DisplayFormatProvider>
                      <App />
                    </DisplayFormatProvider>
                  </CapabilityProvider>
                </ConfirmModalProvider>
              </LoadingProvider>
            </AuthProvider>
          </WebApiProvider>
        </DbProvider>
      </NotificationProvider>
    </ThemeProvider>
  );
};

/**
 * Load the Rust core wasm, the runtime config and the translations before the first render. The loading screen in
 * index.html stays up until the app has painted, and shows its error state when any of these fail.
 */
const bootstrap = async (): Promise<void> => {
  cleanUpLegacyStorage();
  await Promise.all([
    getPlatform().rustCore.init(),
    loadAppConfig().then(initI18n),
  ]);
  renderApp();
};

bootstrap().catch((error) => {
  console.error('Failed to start AliasVault:', error);
  (window as { showAppLoadError?: () => void }).showAppLoadError?.();
});
