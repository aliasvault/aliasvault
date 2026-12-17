let pendingDocument: string | null = null;

/**
 * Hands a received Credential Exchange Format document to the import screen through memory instead of route params.
 */
export const CredentialExchangeHandoff = {
  /**
   * Store a received document for the import screen.
   */
  set(document: string): void {
    pendingDocument = document;
  },

  /**
   * Take the pending document.
   */
  take(): string | null {
    const document = pendingDocument;
    pendingDocument = null;
    return document;
  },
};
