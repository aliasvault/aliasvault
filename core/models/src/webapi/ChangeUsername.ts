/**
 * A request to change the username of the current account, carrying the SRP proof of the master password.
 */
export type ChangeUsernameRequest = {
  newUsername: string;
  clientPublicEphemeral: string;
  clientSessionProof: string;
};

/**
 * A request to check a username before the username change is confirmed.
 */
export type ChangeUsernameValidateRequest = {
  newUsername: string;
};

/**
 * The username as the server stores it, after a check or a change.
 */
export type ChangeUsernameResponse = {
  username: string;
};
