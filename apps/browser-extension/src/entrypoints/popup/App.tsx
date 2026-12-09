import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { HashRouter as Router, Routes, Route, useLocation } from 'react-router-dom';

import DedicatedWindowLayout from '@/entrypoints/popup/components/Layout/DedicatedWindowLayout';
import DefaultLayout from '@/entrypoints/popup/components/Layout/DefaultLayout';
import Header from '@/entrypoints/popup/components/Layout/Header';
import OverlayScrollbar from '@/entrypoints/popup/components/Layout/OverlayScrollbar';
import LoadingSpinner from '@/entrypoints/popup/components/LoadingSpinner';
import { useApp } from '@/entrypoints/popup/context/AppContext';
import { useHeaderButtons } from '@/entrypoints/popup/context/HeaderButtonsContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { NavigationProvider } from '@/entrypoints/popup/context/NavigationContext';
import LoggedOutSettings from '@/entrypoints/popup/pages/auth/LoggedOutSettings';
import Login from '@/entrypoints/popup/pages/auth/Login';
import ServerAdvancedSettings from '@/entrypoints/popup/pages/auth/ServerAdvancedSettings';
import ServerSettings from '@/entrypoints/popup/pages/auth/ServerSettings';
import Unlock from '@/entrypoints/popup/pages/auth/Unlock';
import Upgrade from '@/entrypoints/popup/pages/auth/Upgrade';
import AutofillCard from '@/entrypoints/popup/pages/autofill/AutofillCard';
import AutofillPasskeyAuthenticate from '@/entrypoints/popup/pages/autofill/AutofillPasskeyAuthenticate';
import AutofillPasskeyCreate from '@/entrypoints/popup/pages/autofill/AutofillPasskeyCreate';
import AutofillSafetyCheck from '@/entrypoints/popup/pages/autofill/AutofillSafetyCheck';
import EmailDetails from '@/entrypoints/popup/pages/emails/EmailDetails';
import EmailsList from '@/entrypoints/popup/pages/emails/EmailsList';
import Index from '@/entrypoints/popup/pages/Index';
import ItemAddEdit from '@/entrypoints/popup/pages/items/ItemAddEdit';
import ItemDetails from '@/entrypoints/popup/pages/items/ItemDetails';
import ItemMerge from '@/entrypoints/popup/pages/items/ItemMerge';
import ItemsList from '@/entrypoints/popup/pages/items/ItemsList';
import ItemTypeSelector from '@/entrypoints/popup/pages/items/ItemTypeSelector';
import RecentlyDeleted from '@/entrypoints/popup/pages/items/RecentlyDeleted';
import Reinitialize from '@/entrypoints/popup/pages/Reinitialize';
import AboutSettings from '@/entrypoints/popup/pages/settings/AboutSettings';
import AppearanceSettings from '@/entrypoints/popup/pages/settings/AppearanceSettings';
import AutofillSettings from '@/entrypoints/popup/pages/settings/AutofillSettings';
import AutoLockSettings from '@/entrypoints/popup/pages/settings/AutoLockSettings';
import ClipboardSettings from '@/entrypoints/popup/pages/settings/ClipboardSettings';
import ContextMenuSettings from '@/entrypoints/popup/pages/settings/ContextMenuSettings';
import FolderSharingSettings from '@/entrypoints/popup/pages/settings/FolderSharingSettings';
import IdentityGeneratorSettings from '@/entrypoints/popup/pages/settings/IdentityGeneratorSettings';
import ImportExportSettings from '@/entrypoints/popup/pages/settings/ImportExportSettings';
import LanguageRegionSettings from '@/entrypoints/popup/pages/settings/LanguageRegionSettings';
import PasskeySettings from '@/entrypoints/popup/pages/settings/PasskeySettings';
import PasswordGeneratorSettings from '@/entrypoints/popup/pages/settings/PasswordGeneratorSettings';
import ActiveSessionsSettings from '@/entrypoints/popup/pages/settings/security/ActiveSessionsSettings';
import AuthLogsSettings from '@/entrypoints/popup/pages/settings/security/AuthLogsSettings';
import ChangePasswordSettings from '@/entrypoints/popup/pages/settings/security/ChangePasswordSettings';
import ChangeUsernameSettings from '@/entrypoints/popup/pages/settings/security/ChangeUsernameSettings';
import DeleteAccountSettings from '@/entrypoints/popup/pages/settings/security/DeleteAccountSettings';
import SecuritySettings from '@/entrypoints/popup/pages/settings/security/SecuritySettings';
import Settings from '@/entrypoints/popup/pages/settings/Settings';
import VaultUnlockSettings from '@/entrypoints/popup/pages/settings/VaultUnlockSettings';
import SmsList from '@/entrypoints/popup/pages/sms/SmsList';

import { sendMessage } from '@/utils/messaging/ExtensionMessaging';

import { useMinDurationLoading } from '@/hooks/useMinDurationLoading';

import '@/entrypoints/popup/style.css';
import { clearPendingRedirectUrl } from './hooks/useVaultLockRedirect';

/**
 * Available layout types for different page contexts.
 */
enum LayoutType {
  /** Default layout with header, footer navigation, and full UI */
  DEFAULT = 'default',
  /** Minimal layout for the windows the background opens for one request, logo only, no footer */
  DEDICATED_WINDOW = 'dedicated-window',
  /** Auth layout for login/unlock pages - no footer menu */
  AUTH = 'auth',
}

/**
 * Route configuration.
 */
type RouteConfig = {
  path: string;
  element: React.ReactNode;
  showBackButton?: boolean;
  title?: string;
  /** Layout type to use for this route. Defaults to LayoutType.DEFAULT if not specified. */
  layout?: LayoutType;
};

/**
 * AppContent - Wrapper component that switches between different layout types
 */
const AppContent: React.FC<{
  routes: RouteConfig[];
  isLoading: boolean;
  message: string | null;
  headerButtons: React.ReactNode;
}> = ({ routes, isLoading, message, headerButtons }) => {
  const location = useLocation();
  const authMainRef = useRef<HTMLElement>(null);

  // Find the current route configuration
  const currentRoute = routes.find(route => {
    const pattern = route.path.replace(/:\w+/g, '[^/]+');
    const regex = new RegExp(`^${pattern}$`);
    return regex.test(location.pathname);
  });

  // Get layout type, defaulting to DEFAULT if not specified
  const layoutType = currentRoute?.layout ?? LayoutType.DEFAULT;

  // Common loading overlay
  const loadingOverlay = isLoading && (
    <div className="fixed inset-0 bg-white dark:bg-gray-900 z-50 flex items-center justify-center">
      <LoadingSpinner />
    </div>
  );

  // Common routes component
  const routesComponent = (
    <Routes>
      {routes.map((route) => (
        <Route
          key={route.path}
          path={route.path}
          element={route.element}
        />
      ))}
    </Routes>
  );

  // Render based on layout type
  switch (layoutType) {
    case LayoutType.DEDICATED_WINDOW:
      // Dedicated window layout, minimal UI with just logo header
      return (
        <DedicatedWindowLayout>
          {loadingOverlay}
          {message && (
            <p className="mb-4 text-red-500 dark:text-red-400 text-sm">{message}</p>
          )}
          {routesComponent}
        </DedicatedWindowLayout>
      );

    case LayoutType.AUTH:
      // Auth layout - header only, no footer menu for login/unlock pages
      return (
        <div className="min-h-screen min-w-[350px] bg-white dark:bg-gray-900 flex flex-col max-h-[600px]">
          {loadingOverlay}
          <Header
            routes={routes}
            rightButtons={headerButtons}
          />
          <main
            ref={authMainRef}
            className="flex-1 overflow-y-auto no-scrollbar bg-gray-100 dark:bg-gray-900"
            style={{
              paddingTop: '64px',
              height: '100%',
            }}
          >
            {message && (
              <div className="px-4 pt-0">
                <p className="text-red-500 dark:text-red-400 text-sm">{message}</p>
              </div>
            )}
            {routesComponent}
          </main>
          <OverlayScrollbar targetRef={authMainRef} />
        </div>
      );

    case LayoutType.DEFAULT:
    default:
      // Default layout with full header, footer, navigation
      return (
        <>
          {loadingOverlay}
          <DefaultLayout
            routes={routes}
            headerButtons={headerButtons}
            message={message}
          >
            {routesComponent}
          </DefaultLayout>
        </>
      );
  }
};

/**
 * App component.
 */
const App: React.FC = () => {
  const { t } = useTranslation();
  const app = useApp();
  const { isInitialLoading } = useLoading();
  const [isLoading, setIsLoading] = useMinDurationLoading(true, 150);
  const [message, setMessage] = useState<string | null>(null);
  const { headerButtons } = useHeaderButtons();

  // Move routes definition to useMemo to prevent recreation on every render
  const routes: RouteConfig[] = React.useMemo(() => [
    { path: '/', element: <Index />, showBackButton: false },
    { path: '/reinitialize', element: <Reinitialize />, showBackButton: false },
    { path: '/login', element: <Login />, showBackButton: false, layout: LayoutType.AUTH },
    { path: '/unlock', element: <Unlock />, showBackButton: false, layout: LayoutType.AUTH },
    { path: '/upgrade', element: <Upgrade />, showBackButton: false },
    { path: '/logged-out-settings', element: <LoggedOutSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/server-settings', element: <ServerSettings />, showBackButton: true, title: t('settings.serverConfiguration') },
    { path: '/server-settings/advanced', element: <ServerAdvancedSettings />, showBackButton: true, title: t('app.loginSettings.advancedSettings') },
    { path: '/items', element: <ItemsList />, showBackButton: false },
    { path: '/items/folder/:manifestId/:folderId', element: <ItemsList />, showBackButton: true },
    { path: '/items/select-type', element: <ItemTypeSelector />, showBackButton: true, title: t('items.addNewItem') },
    { path: '/items/add', element: <ItemAddEdit />, showBackButton: true },
    { path: '/items/deleted', element: <RecentlyDeleted />, showBackButton: true, title: t('items.recentlyDeleted.title') },
    { path: '/items/:manifestId/:id/edit', element: <ItemAddEdit />, showBackButton: true },
    { path: '/items/:manifestId/:id/merge', element: <ItemMerge />, showBackButton: true },
    { path: '/items/:manifestId/:id', element: <ItemDetails />, showBackButton: true },
    { path: '/autofill/safety-check', element: <AutofillSafetyCheck />, layout: LayoutType.DEDICATED_WINDOW },
    { path: '/autofill/card', element: <AutofillCard />, layout: LayoutType.DEDICATED_WINDOW },
    { path: '/autofill/passkey-create', element: <AutofillPasskeyCreate />, layout: LayoutType.DEDICATED_WINDOW },
    { path: '/autofill/passkey-authenticate', element: <AutofillPasskeyAuthenticate />, layout: LayoutType.DEDICATED_WINDOW },
    { path: '/emails', element: <EmailsList />, showBackButton: false },
    { path: '/emails/:id', element: <EmailDetails />, showBackButton: true, title: t('emails.title') },
    { path: '/sms', element: <SmsList />, showBackButton: false },
    { path: '/settings', element: <Settings />, showBackButton: false },
    { path: '/settings/unlock-method', element: <VaultUnlockSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/security', element: <SecuritySettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/security/change-password', element: <ChangePasswordSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/security/change-username', element: <ChangeUsernameSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/security/active-sessions', element: <ActiveSessionsSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/security/auth-logs', element: <AuthLogsSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/security/delete-account', element: <DeleteAccountSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/autofill', element: <AutofillSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/context-menu', element: <ContextMenuSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/sharing', element: <FolderSharingSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/clipboard', element: <ClipboardSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/about', element: <AboutSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/language-region', element: <LanguageRegionSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/auto-lock', element: <AutoLockSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/passkeys', element: <PasskeySettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/identity-generator', element: <IdentityGeneratorSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/password-generator', element: <PasswordGeneratorSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/appearance', element: <AppearanceSettings />, showBackButton: true, title: t('common.settings') },
    { path: '/settings/import-export', element: <ImportExportSettings />, showBackButton: true, title: t('common.settings') },  ], [t]);

  useEffect(() => {
    if (!isInitialLoading) {
      setIsLoading(false);
    }
  }, [isInitialLoading, setIsLoading]);

  /**
   * Send heartbeat to background every 5 seconds while popup is open.
   * This extends the auto-lock timer to prevent vault locking while popup is active.
   */
  useEffect(() => {
    // Send initial heartbeat
    sendMessage('POPUP_HEARTBEAT').catch(() => {
      // Ignore errors as background script might not be ready
    });

    // Set up heartbeat interval
    const heartbeatInterval = setInterval(() => {
      sendMessage('POPUP_HEARTBEAT').catch(() => {
        // Ignore errors as background script might not be ready
      });
    }, 5000); // Send heartbeat every 5 seconds

    // Cleanup: clear interval when popup closes
    return () : void => {
      clearInterval(heartbeatInterval);
    };
  }, []);

  /**
   * On initial load, clear any stale pending redirect URL if popup was not opened with a specific hash path.
   */
  useEffect(() => {
    const hasHashPath = window.location.hash && window.location.hash !== '#/' && window.location.hash !== '#';
    if (!hasHashPath) {
      clearPendingRedirectUrl();
    }
  }, []);

  /**
   * Print global message if it exists.
   */
  useEffect(() => {
    if (app.globalMessage) {
      setMessage(app.globalMessage);
    } else {
      setMessage(null);
    }
  }, [app, app.globalMessage]);

  return (
    <Router>
      <NavigationProvider>
        <AppContent
          routes={routes}
          isLoading={isLoading}
          message={message}
          headerButtons={headerButtons}
        />
      </NavigationProvider>
    </Router>
  );
};

export default App;
