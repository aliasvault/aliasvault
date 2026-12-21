/**
 * Represents a delete account request.
 */
export type DeleteAccountRequest = {
  username: string;
  clientPublicEphemeral: string;
  clientSessionProof: string;
  feedbackReason?: string;
  feedbackComment?: string;
};

/**
 * The longest feedback comment the server accepts.
 */
export const DELETE_ACCOUNT_FEEDBACK_MAX_LENGTH = 1000;
