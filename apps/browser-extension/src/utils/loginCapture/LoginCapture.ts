import { isAvAutofillAllowed, isAvSuppressSave } from '@/utils/autofill/Autofill';
import { logFailure } from '@/utils/Diagnostics';
import { LoginFormDetector } from '@/utils/formDetector/login/LoginFormDetector';
import { ServiceDetectionUtility } from '@/utils/serviceDetection/ServiceDetectionUtility';
import { closestAcrossShadow, getDeepEventTarget, queryAllDeep } from '@/utils/ShadowDom';

import type { CapturedLogin, LoginCaptureCallback } from './types';

/** Elements whose click may submit a login, with or without a form around them. */
const SUBMIT_BUTTON_SELECTOR = 'button, input[type="submit"], input[type="button"], input[type="image"], [role="button"]';

/** Input types that can hold a username or email. */
const USERNAME_INPUT_TYPES = ['text', 'email', 'tel'];

/** Attribute values that mark an input as holding the account name, also when the input is hidden. */
const USERNAME_HINT = /^(user(name)?|e-?mail|login|identifier|account)$/i;

/**
 * Detects logins the user submits and extracts the credentials.
 *
 * The listeners sit on the document, so a login needs no form element and no submit event: a click on any button,
 * Enter in an input, a form submit, and a filled password field leaving the page all count as a submission.
 * Whether the login succeeded is not decided here, see LoginFormWatcher.
 */
export class LoginCapture {
  private readonly document: Document;
  private readonly callbacks: Set<LoginCaptureCallback> = new Set();
  private isInitialized = false;

  /** Watches for the filled password field leaving the page, from the first typed password on. */
  private mutationObserver: MutationObserver | null = null;

  /** The password field the user typed in last, and the username that went with it. */
  private typedPasswordField: HTMLInputElement | null = null;
  private typedUsername = '';

  private lastCapturedLogin: CapturedLogin | null = null;

  /**
   * Creates a new LoginCapture instance.
   * @param document - The document to monitor for login submissions.
   */
  public constructor(document: Document) {
    this.document = document;
  }

  /**
   * Start listening for login submissions.
   */
  public initialize(): void {
    if (this.isInitialized) {
      return;
    }

    this.document.addEventListener('submit', this.handleSubmit, true);
    this.document.addEventListener('click', this.handleClick, true);
    this.document.addEventListener('keydown', this.handleKeydown, true);
    this.document.addEventListener('input', this.handleInput, true);

    this.isInitialized = true;
  }

  /**
   * Clean up event listeners and observers.
   */
  public destroy(): void {
    this.mutationObserver?.disconnect();
    this.mutationObserver = null;

    this.document.removeEventListener('submit', this.handleSubmit, true);
    this.document.removeEventListener('click', this.handleClick, true);
    this.document.removeEventListener('keydown', this.handleKeydown, true);
    this.document.removeEventListener('input', this.handleInput, true);

    this.callbacks.clear();
    this.typedPasswordField = null;
    this.typedUsername = '';
    this.lastCapturedLogin = null;
    this.isInitialized = false;
  }

  /**
   * Register a callback to be called when a login is captured.
   * @param callback - The callback function to register.
   * @returns A function to unsubscribe the callback.
   */
  public onLoginCapture(callback: LoginCaptureCallback): () => void {
    this.callbacks.add(callback);
    return () => this.callbacks.delete(callback);
  }

  /**
   * Whether the page shows a password field, which is how a login form that is still there is recognized.
   */
  public hasVisiblePasswordField(): boolean {
    return queryAllDeep<HTMLInputElement>(this.document, 'input[type="password"]').some(input => this.isElementVisible(input));
  }

  /**
   * Handle a form submit event.
   */
  private handleSubmit = (event: Event): void => {
    const form = event.target as Element | null;
    if (form && form.tagName?.toLowerCase() === 'form') {
      this.captureFrom(form as HTMLFormElement);
    }
  };

  /**
   * Handle a click, which submits a login when it lands on a button.
   */
  private handleClick = (event: Event): void => {
    const button = closestAcrossShadow(getDeepEventTarget(event), SUBMIT_BUTTON_SELECTOR);
    if (button) {
      this.captureFrom(closestAcrossShadow(button, 'form') as HTMLFormElement | null);
    }
  };

  /**
   * Handle Enter in an input, which submits a login without a button.
   */
  private handleKeydown = (event: Event): void => {
    const target = getDeepEventTarget(event);
    if ((event as KeyboardEvent).key === 'Enter' && target?.tagName?.toLowerCase() === 'input') {
      this.captureFrom(closestAcrossShadow(target, 'form') as HTMLFormElement | null);
    }
  };

  /**
   * Remember the password field the user types in, so its value can still be read when the page removes it.
   */
  private handleInput = (event: Event): void => {
    const target = getDeepEventTarget(event) as HTMLInputElement | null;
    if (target?.tagName?.toLowerCase() !== 'input' || target.type !== 'password' || !this.isSaveAllowed(target)) {
      return;
    }

    // The username is looked up once per field, not on every keystroke.
    if (this.typedPasswordField !== target) {
      const form = closestAcrossShadow(target, 'form') as HTMLFormElement | null;
      this.typedPasswordField = target;
      this.typedUsername = this.findUsername(this.inputsIn(form), target, form);
    }

    if (!this.mutationObserver && this.document.body) {
      this.mutationObserver = new MutationObserver(() => this.handleMutations());
      this.mutationObserver.observe(this.document.body, { childList: true, subtree: true });
    }
  };

  /**
   * A filled password field that left the page counts as a submitted login, for pages that submit without a button or form.
   */
  private handleMutations(): void {
    const field = this.typedPasswordField;
    if (!field || field.isConnected) {
      return;
    }

    this.typedPasswordField = null;
    this.mutationObserver?.disconnect();
    this.mutationObserver = null;
    if (field.value) {
      this.emitLogin(this.buildCapturedLogin(this.typedUsername, field.value));
    }
  }

  /**
   * Capture the login in a form, or the one outside any form when the page has no form element.
   */
  private captureFrom(form: HTMLFormElement | null): void {
    // Outside a form only a login with a password counts, so the page-wide search waits for a typed or filled password.
    if (form ? !this.isSaveAllowed(form) : !this.typedPasswordField) {
      return;
    }

    const credentials = this.extractCredentials(this.inputsIn(form), form);
    if (credentials) {
      this.emitLogin(this.buildCapturedLogin(credentials.username, credentials.password));
    }
  }

  /**
   * Whether the page allows offering to save what is typed in this element.
   */
  private isSaveAllowed(element: Element): boolean {
    return isAvAutofillAllowed(element) && !isAvSuppressSave(element);
  }

  /**
   * The inputs of a form, or all inputs outside any form.
   */
  private inputsIn(form: HTMLFormElement | null): HTMLInputElement[] {
    return form ? queryAllDeep<HTMLInputElement>(form, 'input') : queryAllDeep<HTMLInputElement>(this.document, 'input').filter(input => !closestAcrossShadow(input, 'form'));
  }

  /**
   * Extract the username and password from a set of inputs. Either may be empty, for one step of a multi-step login.
   */
  private extractCredentials(inputs: HTMLInputElement[], form: HTMLFormElement | null): { username: string; password: string } | null {
    const passwordFields = inputs.filter(input => input.type === 'password' && input.value && this.isElementVisible(input) && this.isSaveAllowed(input));
    const passwordField = this.pickPasswordField(passwordFields);

    if (!passwordField) {
      // A username step without a password field: only trust a form, where the field can be identified.
      const username = form ? this.findUsername(inputs, null, form) : '';
      return username ? { username, password: '' } : null;
    }

    return { username: this.findUsername(inputs, passwordField, form), password: passwordField.value };
  }

  /**
   * Pick the password to save: the new one on a change-password form (current, new, confirm), else the first.
   */
  private pickPasswordField(passwordFields: HTMLInputElement[]): HTMLInputElement | null {
    if (passwordFields.length < 2) {
      return passwordFields[0] ?? null;
    }

    const newPassword = passwordFields.find(input => input.autocomplete === 'new-password');
    if (newPassword) {
      return newPassword;
    }

    // Two equal values are a password and its confirmation, two different ones the current and the new password.
    const [first, second] = passwordFields;
    return passwordFields.length === 2 && first.value === second.value ? first : second;
  }

  /**
   * Find the username that goes with a password field, or the one in a form without a password field.
   */
  private findUsername(inputs: HTMLInputElement[], passwordField: HTMLInputElement | null, form: HTMLFormElement | null): string {
    const anchor = passwordField ?? form;
    if (anchor) {
      const fields = new LoginFormDetector(this.document, anchor).getForm();
      const detected = fields?.usernameField?.value || fields?.emailField?.value;
      if (detected) {
        return detected;
      }
    }

    if (!passwordField) {
      return '';
    }

    // Fallback: the nearest filled text input before the password field.
    const before = inputs.slice(0, Math.max(inputs.indexOf(passwordField), 0));
    const visible = before.reverse().find(input => USERNAME_INPUT_TYPES.includes(input.type) && input.value && this.isElementVisible(input));
    if (visible) {
      return visible.value;
    }

    // The password step of a multi-step login often carries the username in a hidden input.
    const hidden = inputs.find(input => input !== passwordField && input.value && input.type !== 'password' && (input.autocomplete === 'username' || USERNAME_HINT.test(input.name) || USERNAME_HINT.test(input.id)));
    return hidden?.value ?? '';
  }

  /**
   * Check if an element is visible.
   */
  private isElementVisible(element: HTMLElement): boolean {
    if (!element.isConnected) {
      return false;
    }

    // Also catches a hidden ancestor, which the element's own computed style does not show.
    if (typeof element.checkVisibility === 'function') {
      return element.checkVisibility({ visibilityProperty: true });
    }

    const style = window.getComputedStyle(element);
    return style.display !== 'none' && style.visibility !== 'hidden' && parseFloat(style.opacity) > 0;
  }

  /**
   * Build a CapturedLogin object from extracted values.
   */
  private buildCapturedLogin(username: string, password: string): CapturedLogin {
    const domain = window.location.hostname;
    const suggestedName = ServiceDetectionUtility.getSuggestedServiceName(this.document, window.location)[0] || domain;

    return { username, password, url: window.location.href, domain, timestamp: Date.now(), suggestedName, submitted: true };
  }

  /**
   * Emit a captured login to all registered callbacks, once per identical login within 5 seconds.
   */
  private emitLogin(login: CapturedLogin): void {
    const last = this.lastCapturedLogin;
    if (last && last.username === login.username && last.password === login.password && last.domain === login.domain && login.timestamp - last.timestamp < 5000) {
      return;
    }

    this.lastCapturedLogin = login;

    for (const callback of this.callbacks) {
      try {
        callback(login);
      } catch (error) {
        logFailure('[AliasVault] Error in login capture callback', error);
      }
    }
  }
}
