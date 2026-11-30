import { describe, it, expect, afterEach, vi } from 'vitest';

import { LoginDetector } from '../LoginDetector';

import { createTestEnvironment, cleanupTestEnvironment, setGlobalWindow, MockMutationObserver } from './TestUtils';

import type { JSDOM } from 'jsdom';

/**
 * Create an initialized detector for a page and the callback that receives its captures.
 */
function setup(html: string): { detector: LoginDetector; callback: ReturnType<typeof vi.fn>; document: Document; window: JSDOM['window'] } {
  const { document, window } = createTestEnvironment(`<html><body>${html}</body></html>`);
  setGlobalWindow(window);

  const detector = new LoginDetector(document);
  detector.initialize();

  const callback = vi.fn();
  detector.onLoginCapture(callback);

  return { detector, callback, document, window };
}

describe('LoginDetector single-page logins', () => {
  let detector: LoginDetector;

  afterEach(() => {
    detector?.destroy();
    cleanupTestEnvironment();
  });

  it('should capture a login without a form element when a button is clicked', () => {
    const page = setup(`
      <div>
        <input type="email" id="email" name="email" value="user@example.com">
        <input type="password" id="password" value="secret">
        <div role="button" id="login">Log in</div>
      </div>
    `);
    detector = page.detector;

    page.document.getElementById('password')?.dispatchEvent(new page.window.Event('input', { bubbles: true }));
    page.document.getElementById('login')?.dispatchEvent(new page.window.Event('click', { bubbles: true }));

    expect(page.callback).toHaveBeenCalledTimes(1);
    expect(page.callback.mock.calls[0][0]).toMatchObject({ username: 'user@example.com', password: 'secret', submitted: true });
  });

  it('should not search the page on a click outside a form before a password is typed', () => {
    const page = setup(`
      <div>
        <input type="email" id="email" name="email" value="user@example.com">
        <input type="password" id="password" value="secret">
        <div role="button" id="login">Log in</div>
      </div>
    `);
    detector = page.detector;
    const querySpy = vi.spyOn(page.document, 'querySelectorAll');

    page.document.getElementById('login')?.dispatchEvent(new page.window.Event('click', { bubbles: true }));

    expect(page.callback).not.toHaveBeenCalled();
    expect(querySpy).not.toHaveBeenCalled();
  });

  it('should capture when Enter is pressed in an input', () => {
    const page = setup(`
      <form>
        <input type="text" id="username" name="username" value="testuser">
        <input type="password" id="password" value="secret">
      </form>
    `);
    detector = page.detector;

    page.document.getElementById('password')?.dispatchEvent(new page.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(page.callback).toHaveBeenCalledTimes(1);
    expect(page.callback.mock.calls[0][0]).toMatchObject({ username: 'testuser', password: 'secret' });
  });

  it('should not capture on other keys', () => {
    const page = setup(`
      <form>
        <input type="text" id="username" name="username" value="testuser">
        <input type="password" id="password" value="secret">
      </form>
    `);
    detector = page.detector;

    page.document.getElementById('password')?.dispatchEvent(new page.window.KeyboardEvent('keydown', { key: 'a', bubbles: true }));

    expect(page.callback).not.toHaveBeenCalled();
  });

  it('should capture a typed password when its field is removed from the page', () => {
    const page = setup(`
      <div id="login">
        <input type="text" id="username" name="username" value="testuser">
        <input type="password" id="password" value="secret">
        <span id="go">Continue</span>
      </div>
    `);
    detector = page.detector;

    page.document.getElementById('password')?.dispatchEvent(new page.window.Event('input', { bubbles: true }));
    expect(page.callback).not.toHaveBeenCalled();

    page.document.getElementById('login')?.remove();
    (page.document.body as unknown as { __mutationObserver: MockMutationObserver }).__mutationObserver.trigger([]);

    expect(page.callback).toHaveBeenCalledTimes(1);
    expect(page.callback.mock.calls[0][0]).toMatchObject({ username: 'testuser', password: 'secret', submitted: true });
  });

  it('should take the new password from a change-password form', () => {
    const page = setup(`
      <form>
        <input type="text" id="username" name="username" value="testuser">
        <input type="password" id="current" value="old-secret">
        <input type="password" id="new" value="new-secret">
        <input type="password" id="confirm" value="new-secret">
        <button type="submit">Change</button>
      </form>
    `);
    detector = page.detector;

    page.document.querySelector('form')?.dispatchEvent(new page.window.Event('submit', { bubbles: true }));

    expect(page.callback.mock.calls[0][0].password).toBe('new-secret');
  });

  it('should take the password from a sign-up form with a confirmation field', () => {
    const page = setup(`
      <form>
        <input type="email" id="email" name="email" value="user@example.com">
        <input type="password" id="password" value="secret">
        <input type="password" id="confirm" value="secret">
        <button type="submit">Sign up</button>
      </form>
    `);
    detector = page.detector;

    page.document.querySelector('form')?.dispatchEvent(new page.window.Event('submit', { bubbles: true }));

    expect(page.callback.mock.calls[0][0]).toMatchObject({ username: 'user@example.com', password: 'secret' });
  });

  it('should read the username from a hidden input on the password step', () => {
    const page = setup(`
      <form>
        <input type="hidden" name="identifier" value="user@example.com">
        <input type="password" id="password" value="secret">
        <button type="submit">Next</button>
      </form>
    `);
    detector = page.detector;

    page.document.querySelector('form')?.dispatchEvent(new page.window.Event('submit', { bubbles: true }));

    expect(page.callback.mock.calls[0][0]).toMatchObject({ username: 'user@example.com', password: 'secret' });
  });

  it('should report whether a visible password field is on the page', () => {
    const page = setup(`<form><input type="password" id="password" value=""></form>`);
    detector = page.detector;

    expect(detector.hasVisiblePasswordField()).toBe(true);

    page.document.querySelector('form')?.remove();
    expect(detector.hasVisiblePasswordField()).toBe(false);
  });
});
