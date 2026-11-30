/**
 * Save prompt card in the top-right corner of the page, offering to save a captured login or update a stored password.
 * It stays until the user answers: the background decides on every page load whether it is shown again.
 */

import { uiIconSvg } from '@aliasvault/models/icons';

import { getLogoMarkSvg } from '@/utils/constants/logo';
import type { PendingLoginPrompt, SavePromptOptions } from '@/utils/loginDetector';

import { t } from '@/i18n/StandaloneI18n';

/** Reference to the current save prompt element */
let currentPrompt: HTMLElement | null = null;

/** What the current prompt shows, to skip redrawing the same prompt. */
let currentKey: string | null = null;

/**
 * Identify a prompt by what it shows.
 */
function promptKey(prompt: PendingLoginPrompt): string {
  return [prompt.kind, prompt.domain, prompt.username, prompt.name].join('\n');
}

/**
 * Create and show the save prompt card, replacing one that shows another login.
 * @param container - The shadow DOM container to append the prompt to.
 * @param options - The login to show and what to do with the user's answer.
 */
export async function showSavePrompt(container: HTMLElement, options: SavePromptOptions): Promise<void> {
  const key = promptKey(options.prompt);
  if (currentPrompt && currentKey === key) {
    return;
  }

  // The countdown ran out on an earlier page.
  if (!(options.prompt.dismissAt > Date.now())) {
    options.onDismiss();
    return;
  }

  currentPrompt?.remove();
  currentKey = key;

  const prompt = document.createElement('div');
  prompt.className = 'av-save-prompt';
  currentPrompt = prompt;
  prompt.innerHTML = await createPromptHTML(options.prompt);

  // Another prompt, or a removal, came in while the texts loaded.
  if (currentPrompt !== prompt) {
    return;
  }

  container.appendChild(prompt);
  requestAnimationFrame(() => prompt.classList.add('av-save-prompt--visible'));
  setupEventListeners(prompt, options);
}

/**
 * Remove the current save prompt.
 */
export function removeSavePrompt(): void {
  const prompt = currentPrompt;
  currentPrompt = null;
  currentKey = null;

  if (prompt) {
    prompt.classList.remove('av-save-prompt--visible');
    // Wait for the slide-out animation before removing
    setTimeout(() => prompt.remove(), 200);
  }
}

/**
 * Check if a save prompt is currently visible.
 */
export function isSavePromptVisible(): boolean {
  return currentPrompt !== null;
}

/**
 * Create the HTML for the save prompt.
 */
async function createPromptHTML(prompt: PendingLoginPrompt): Promise<string> {
  const isUpdate = prompt.kind === 'update';
  const [title, saveText, neverText, dismissText] = await Promise.all([
    t(isUpdate ? 'content.savePrompt.updateTitle' : 'content.savePrompt.title'),
    t('common.save'),
    t('content.savePrompt.neverForThisSite'),
    t('common.dismiss'),
  ]);

  const name = isUpdate
    ? `<span class="av-save-prompt__item-name">${escapeHtml(prompt.name)}</span>`
    : `<input type="text" class="av-save-prompt__service-input" value="${escapeHtml(prompt.name)}" />`;

  return `
    <div class="av-save-prompt__content">
      <div class="av-save-prompt__header">
        <div class="av-save-prompt__icon">
          ${getLogoMarkSvg(24, 24)}
        </div>
        <div class="av-save-prompt__title">${escapeHtml(title)}</div>
        <button class="av-save-prompt__btn av-save-prompt__btn--dismiss" aria-label="${escapeHtml(dismissText)}">
          ${uiIconSvg('x', { width: '16', height: '16' })}
        </button>
      </div>
      <div class="av-save-prompt__fields">
        ${name}
        <div class="av-save-prompt__credentials">
          <span class="av-save-prompt__username">${escapeHtml(prompt.username)}</span>
          <span class="av-save-prompt__password">${'•'.repeat(12)}</span>
        </div>
      </div>
      <span class="av-save-prompt__error" role="alert"></span>
      <div class="av-save-prompt__actions">
        <button class="av-save-prompt__btn av-save-prompt__btn--never">${escapeHtml(neverText)}</button>
        <button class="av-save-prompt__btn av-save-prompt__btn--save">${escapeHtml(saveText)}</button>
      </div>
      <div class="av-save-prompt__countdown">
        <div class="av-save-prompt__countdown-bar"></div>
      </div>
    </div>
  `;
}

/**
 * Set up event listeners for the prompt buttons.
 */
function setupEventListeners(prompt: HTMLElement, options: SavePromptOptions): void {
  const saveBtn = prompt.querySelector<HTMLButtonElement>('.av-save-prompt__btn--save');
  const serviceInput = prompt.querySelector<HTMLInputElement>('.av-save-prompt__service-input');
  const errorText = prompt.querySelector<HTMLElement>('.av-save-prompt__error');

  /**
   * Save the login, and keep the prompt open with the error when that fails.
   */
  const save = async (): Promise<void> => {
    if (!saveBtn || saveBtn.disabled) {
      return;
    }

    saveBtn.disabled = true;
    const error = await options.onSave(serviceInput?.value || options.prompt.name);
    if (error === null) {
      removeSavePrompt();
      return;
    }

    saveBtn.disabled = false;
    if (errorText) {
      errorText.textContent = error;
    }
  };

  /**
   * Close the prompt for good.
   */
  const dismiss = (): void => {
    removeSavePrompt();
    options.onDismiss();
  };

  // The bar runs for the time left and pauses while the prompt is hovered or focused (see style.css).
  const countdown = prompt.querySelector<HTMLElement>('.av-save-prompt__countdown-bar');
  if (countdown) {
    const remainingMs = Math.max(0, options.prompt.dismissAt - Date.now());
    countdown.style.setProperty('--av-countdown-from', String(Math.min(1, remainingMs / options.prompt.dismissAfterMs)));
    countdown.style.animationDuration = `${remainingMs}ms`;
    countdown.addEventListener('animationend', dismiss);
  }

  saveBtn?.addEventListener('click', () => void save());
  prompt.querySelector('.av-save-prompt__btn--dismiss')?.addEventListener('click', dismiss);
  prompt.querySelector('.av-save-prompt__btn--never')?.addEventListener('click', () => {
    removeSavePrompt();
    options.onNeverSave();
  });

  prompt.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      dismiss();
    } else if (e.key === 'Enter' && e.target === serviceInput) {
      e.preventDefault();
      void save();
    }
  });
}

/**
 * Escape HTML special characters to prevent XSS.
 */
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
