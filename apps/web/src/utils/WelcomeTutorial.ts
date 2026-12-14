import type SqliteClient from '@aliasvault/client/database/SqliteClient';

/**
 * Whether the vault still opens on the welcome tutorial: it was never finished and the vault holds no items.
 */
export const needsWelcomeTutorial = (client: SqliteClient): boolean => client.settings.getSetting('TutorialDone', 'False').toLowerCase() !== 'true' && client.items.getAll().length === 0;
