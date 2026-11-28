import { apiErrorCodeOf } from '../api/errors/ApiRequestError';

import { SrpAuthService } from './SrpAuthService';
import { UsernameChangeService, type UsernameChangeApi } from './UsernameChangeService';

/** Pause after typing before a new username is checked. */
const USERNAME_CHECK_DELAY_MS = 700;

/** The state of the check of the typed username. */
export type UsernameCheck =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'available'; username: string }
  | { status: 'unavailable'; error: unknown };

/**
 * Checks a new username availability while it is typed.
 */
export class UsernameAvailabilityCheck {
  private readonly answers = new Map<string, UsernameCheck>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private current = '';

  /**
   * Creates a check that reports its state to the screen.
   * @param webApi - the API client to use
   * @param onChange - receives the state for the current text
   */
  public constructor(private readonly webApi: UsernameChangeApi, private readonly onChange: (check: UsernameCheck) => void) {}

  /**
   * Check the typed username after a pause. Empty text, the current username and names checked before send no request.
   * @param value - the typed username
   * @param currentUsername - the username of the account
   */
  public update(value: string, currentUsername: string): void {
    this.cancel();
    const username = SrpAuthService.normalizeUsername(value);
    this.current = username;
    if (username === '' || username === SrpAuthService.normalizeUsername(currentUsername)) {
      this.onChange({ status: 'idle' });
      return;
    }

    const answer = this.answers.get(username);
    if (answer) {
      this.onChange(answer);
      return;
    }

    this.onChange({ status: 'checking' });
    this.timer = setTimeout(() => void this.check(username), USERNAME_CHECK_DELAY_MS);
  }

  /**
   * Stop a scheduled check and ignore one that is still running, e.g. when the screen closes.
   */
  public cancel(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.current = '';
  }

  /**
   * Ask the server about one username and report the answer if the text has not changed since.
   * @param username - the normalized username
   */
  private async check(username: string): Promise<void> {
    this.timer = null;
    let answer: UsernameCheck;
    try {
      answer = { status: 'available', username: await UsernameChangeService.validateNewUsername(this.webApi, username) };
      this.answers.set(username, answer);
    } catch (error) {
      answer = { status: 'unavailable', error };

      // A rate limit or network error may pass on a later try, so only a refusal with another error code is remembered.
      const code = apiErrorCodeOf(error);
      if (code && code !== 'RATE_LIMIT_EXCEEDED') {
        this.answers.set(username, answer);
      }
    }

    if (this.current === username) {
      this.onChange(answer);
    }
  }
}
