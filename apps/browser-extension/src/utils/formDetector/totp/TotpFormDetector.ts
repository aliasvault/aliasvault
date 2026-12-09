import { devLog } from '@/utils/devLogger/DevLogger';
import { describeElement } from '@/utils/formDetector/FieldDescription';
import { includeTerms, specificIncludeTerms } from '@/utils/formDetector/FieldPatterns';
import { FormDetector } from '@/utils/formDetector/FormDetector';
import { DetectedFieldType } from '@/utils/formDetector/FormFields';
import { getComposedParentElement, queryAllDeep } from '@/utils/ShadowDom';

import { findSplitCodeGroup, isInSameSplitTotpGroup } from './SplitTotpInputs';
import { CombinedEmailVerificationPatterns, CombinedTotpFieldPattern } from './TotpFieldPatterns';
import { type TotpFormFields } from './TotpFormFields';

/** How many ancestors above a split code group are searched for the text that asks for the code. */
const MAX_CODE_PROMPT_DEPTH = 3;

/**
 * Detects the one-time code field of a 2FA form, which can be a single input or a group of one-digit boxes.
 */
export class TotpFormDetector extends FormDetector<TotpFormFields> {
  protected readonly fieldType = DetectedFieldType.Totp;

  protected readonly explicitAutocompleteTokens = ['one-time-code'];

  /**
   * The 2FA field of the form around the clicked element, or of the whole document without one.
   */
  public getForm(): TotpFormFields {
    return this.detectForm();
  }

  /**
   * Whether the clicked element is the 2FA field or one box of it.
   */
  protected claimsClickedField(): boolean {
    if (this.hasTooManyInputs(this.getFormWrapper())) {
      return false;
    }

    const totpField = this.getClickedTotpField();
    devLog('[TotpFormDetector] getDetectedFieldType:', totpField ? 'totp' : 'null', '-', describeElement(this.clickedElement));
    return totpField !== null;
  }

  /**
   * Whether the clicked element is a 2FA field with a 2FA signal of its own, which no login field type may claim.
   */
  public isSpecificTotpField(): boolean {
    const totpField = this.getClickedTotpField();
    return totpField !== null && this.hasTotpFormContext(totpField);
  }

  /**
   * Create a form entry.
   */
  protected detectFormFields(wrapper: HTMLElement | null): TotpFormFields {
    return { form: wrapper as HTMLFormElement, totpField: this.findTotpField(wrapper) };
  }

  /**
   * The 2FA field when the clicked element is it or a box of its split group, else null.
   */
  private getClickedTotpField(): HTMLInputElement | null {
    const totpField = this.detectForm().totpField;
    const isClicked = totpField !== null && this.getClickedElements().some(el => el === totpField || (el.tagName === 'INPUT' && isInSameSplitTotpGroup(el as HTMLInputElement, totpField)));
    return isClicked ? totpField : null;
  }

  /**
   * Find a TOTP/2FA input field in the form.
   * Uses pattern matching and heuristics specific to TOTP fields.
   */
  public findTotpField(form: HTMLElement | null, excludeElements: HTMLInputElement[] = []): HTMLInputElement | null {
    // Check if this is an email verification form (not TOTP/2FA)
    if (this.isEmailVerificationForm()) {
      return null;
    }

    // First try pattern-based detection
    const candidates = this.findAllInputFields(form, CombinedTotpFieldPattern, ['text', 'number', 'password'], excludeElements);

    // Filter out parent-child duplicates
    const filteredCandidates = this.filterOutNestedDuplicates(candidates);

    if (filteredCandidates.length > 0) {
      return filteredCandidates[0];
    }

    // Additional heuristics for TOTP fields that may not match patterns
    const allInputs = form
      ? Array.from(form.querySelectorAll<HTMLInputElement>('input'))
      : queryAllDeep<HTMLInputElement>(this.document, 'input');

    for (const input of allInputs) {
      if (!this.isElementVisible(input, this.checksOpacity)) {
        continue;
      }

      /*
       * Apply the TOTP entry's exclude list to the heuristic fallback too
       * (e.g. don't classify a "test-tokenfield" widget as TOTP).
       */
      if (this.matchesEntryExclude(input, CombinedTotpFieldPattern)) {
        continue;
      }

      if (this.hasExplicitAutocomplete(input)) {
        return input;
      }

      // Check for maxLength=6 combined with inputmode="numeric"
      const maxLength = input.maxLength;
      const inputMode = input.getAttribute('inputmode');
      if (maxLength === 6 && inputMode === 'numeric') {
        return input;
      }

      // Check for type="tel" with maxLength=6 (common for 2FA codes like Entra ID)
      const inputType = input.type?.toLowerCase();
      if (inputType === 'tel' && maxLength === 6) {
        return input;
      }

      // Check for numeric pattern attribute with length constraint
      const pattern = input.getAttribute('pattern');
      if (pattern && (/^\[0-9\]/.test(pattern) || /^\\d/.test(pattern)) && (maxLength === 6 || maxLength === 1)) {
        return input;
      }

      // Check for maxLength=1 with inputmode="numeric" (split TOTP inputs)
      if (maxLength === 1 && inputMode === 'numeric') {
        return input;
      }

      // A box of a split group of 5 to 8 boxes next to text that asks for a code, such as Steam's letter and digit boxes.
      const splitCodeGroup = findSplitCodeGroup(input);
      if (splitCodeGroup && this.hasCodePrompt(splitCodeGroup)) {
        return input;
      }

      /*
       * Check for a 6-character code field whose own attributes give no 2FA signal
       * but whose surrounding form context clearly identifies a two-factor challenge. 
       * The strong context patterns keep this from matching unrelated short fields (zip/coupon/PIN inputs).
       */
      if (maxLength === 6 &&
          (inputType === 'text' || inputType === 'tel' || inputType === 'number') &&
          this.hasTotpFormContext(input)) {
        return input;
      }
    }

    return null;
  }

  /**
   * Check whether the form context surrounding an input clearly indicates a two-factor
   * challenge. Walks up a bounded number of ancestors collecting identifying attributes
   * (id/name/class) and nearby heading/legend text, then searches it for the TOTP field
   * patterns. Only the `specific` TOTP terms are used (generic ones like "code"/"token"
   * are skipped) so this fires on an unambiguous 2FA signal; used to classify short code
   * fields that carry no 2FA signal of their own.
   */
  private hasTotpFormContext(input: HTMLInputElement): boolean {
    const parts: string[] = [];
    let node: HTMLElement | null = input;
    let depth = 0;

    while (node && depth < 8) {
      parts.push(node.id);
      parts.push(node.getAttribute('name') ?? '');
      parts.push(node.getAttribute('class') ?? '');

      // Capture heading/legend text that sits as a direct child at this level.
      const headings = node.querySelectorAll(':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6, :scope > legend');
      headings.forEach(heading => parts.push(heading.textContent ?? ''));

      node = node.parentElement;
      depth++;
    }

    const context = parts.join(' ').toLowerCase();
    return specificIncludeTerms(CombinedTotpFieldPattern).some(pattern => context.includes(pattern));
  }

  /**
   * Whether the nearest text around the element (in the first of its ancestors that holds any) names a 2FA code.
   */
  private hasCodePrompt(element: HTMLElement): boolean {
    let node: HTMLElement | null = element;
    for (let depth = 0; node && depth <= MAX_CODE_PROMPT_DEPTH; depth++) {
      const text = node.textContent?.trim().toLowerCase() ?? '';
      if (text) {
        return this.lastWordMatch(text, includeTerms(CombinedTotpFieldPattern)).end >= 0;
      }
      node = node.parentElement;
    }
    return false;
  }

  /**
   * Check if the form context indicates this is an email verification form.
   * Email verification forms should not be treated as TOTP/2FA forms.
   *
   * This method uses localized heuristics to avoid false positives from unrelated page content.
   * It looks for specific patterns that distinguish email verification from TOTP/2FA authentication.
   */
  private isEmailVerificationForm(): boolean {
    if (!this.clickedElement) {
      return false;
    }

    /*
     * Search upward from the clicked element to find visible text and links
     * This gives us a localized context without needing to scan the entire page
     */
    let searchRoot: HTMLElement = this.clickedElement;
    let depth = 0;

    // Go up to find a reasonable container (max 15 levels).
    let searchParent = getComposedParentElement(searchRoot) as HTMLElement | null;
    while (searchParent && depth < 15) {
      searchRoot = searchParent;
      searchParent = getComposedParentElement(searchRoot) as HTMLElement | null;
      depth++;

      // Stop if we found a form, dialog, or main container
      if (searchRoot.tagName === 'FORM' ||
          searchRoot.getAttribute('role') === 'dialog' ||
          searchRoot.tagName === 'MAIN' ||
          searchRoot.id ||
          searchRoot.className.includes('container')) {
        break;
      }
    }

    // Get text content and links from this localized area
    const contextText = searchRoot.textContent || '';
    const links = Array.from(searchRoot.querySelectorAll('a, button'));
    const linkTexts = links.map(link => link.textContent?.toLowerCase() || '');
    const allLinkText = linkTexts.join(' ');

    /*
     * Check for email address pattern (including masked like "user@***.com")
     * Email verification forms typically display the email address
     * Pattern: something @ something . something (allows masked emails with asterisks)
     */
    const hasEmailPattern = /[a-z0-9*.\-_]+@[a-z0-9*.-]+\.[a-z*]{2,}/i.test(contextText);

    if (!hasEmailPattern) {
      // No email shown = not email verification
      return false;
    }

    // Check for "resend code" links using language-aware patterns (common in email verification, rare in TOTP)
    const hasResend = CombinedEmailVerificationPatterns.resendCode.some(pattern => pattern.test(allLinkText));

    // Check for "change/update email" options using language-aware patterns
    const hasChangeEmail = CombinedEmailVerificationPatterns.changeEmail.some(pattern => pattern.test(allLinkText));

    // Email verification = shows email AND has resend OR change email option
    return hasEmailPattern && (hasResend || hasChangeEmail);
  }
}
