import { devLog } from '@/utils/devLogger/DevLogger';
import { describeElement, getDescribingHosts, getFieldTexts, getLabelForText, getNearbyLabelTexts, readFieldAttribute } from '@/utils/formDetector/FieldDescription';
import { CombinedFieldExclusionPatterns, type FieldPatternEntry, includeTerms } from '@/utils/formDetector/FieldPatterns';
import { DetectedFieldType, type FormFields } from '@/utils/formDetector/FormFields';
import { type BirthdateFields, DEFAULT_DATE_FORMAT, detectDateFormat } from '@/utils/formDetector/shared/BirthdateFields';
import { type GenderChoice, genderOptions, labelTexts } from '@/utils/formDetector/shared/GenderFields';
import { closestAcrossShadow, collectShadowRoots, getComposedParentElement } from '@/utils/ShadowDom';

/** Most inputs a form can have and still be scanned; a bigger one is no form we fill, and scanning it slows the page down. */
const MAX_FORM_INPUTS = 200;

/**
 * Base class for the detector of a specific form autofill type (e.g. login, card): contains common logic that all form detectors use.
 */
export abstract class FormDetector<TFields extends FormFields> {
  protected readonly document: Document;
  protected readonly clickedElement: HTMLElement | null;
  private readonly visibilityCache: Map<HTMLElement, boolean>;

  /**
   * Shadow roots per search root, cached for the lifetime of this detector.
   */
  private readonly shadowRootCache: Map<Document | HTMLElement, ShadowRoot[]> = new Map();

  /** Which element/check caused the last isElementVisible() call to return false (devLog diagnostics). */
  private lastHiddenReason: string | null = null;

  /** Cached result of detectForm(). */
  private detectedForm: TFields | undefined;

  /** The field type this detector claims. */
  protected abstract readonly fieldType: DetectedFieldType;

  /** Autocomplete tokens that name a field this detector fills, so the search/filter exclusions never drop it. */
  protected abstract readonly explicitAutocompleteTokens: string[];

  /** Words that mark a field as one that must never be filled, such as a search box (see {@link matchesExclusionPatterns}). */
  protected readonly exclusionPatterns: string[] = CombinedFieldExclusionPatterns;

  /** The fields of the form that hold a person's email or name, which another form type may fill too. */
  protected readonly sharedFields: readonly string[] = [];

  /**
   * Constructor.
   */
  public constructor(document: Document, clickedElement?: HTMLElement) {
    this.document = document;
    this.visibilityCache = new Map();

    /*
     * Only trust clickedElement if it and its ancestors are visible.
     */
    if (clickedElement) {
      /*
       * Check parents strictly (including opacity) in one walk up from the direct parent, so a
       * position:fixed ancestor is seen before the off-screen ancestors it escapes from.
       */
      const parent = getComposedParentElement(clickedElement) as HTMLElement | null;
      const parentVisible = !parent || parent === this.document.body || this.isElementVisible(parent, true);

      // Check element itself without opacity check (allow opacity:0 for transitions)
      const style = document.defaultView?.getComputedStyle(clickedElement);
      const elementStrictlyHidden = style?.display === 'none' || style?.visibility === 'hidden';

      if (parentVisible && !elementStrictlyHidden) {
        this.clickedElement = clickedElement;
      } else {
        devLog('[FormDetector] Clicked element rejected as hidden:', describeElement(clickedElement),
          !parentVisible
            ? `- failing check: ${this.lastHiddenReason ?? 'unknown'}`
            : `- element itself hidden (display=${style?.display}, visibility=${style?.visibility})`);
        this.clickedElement = null;
      }
    } else {
      this.clickedElement = null;
    }
  }

  /**
   * The fields of the form around the clicked element.
   */
  public abstract getForm(): TFields | null;

  /**
   * This detector's field type when the clicked element is a field it fills, else null. The types stored on the field by an
   * earlier detection are used as-is.
   */
  public getDetectedFieldType(): DetectedFieldType | null {
    if (!this.clickedElement) {
      return null;
    }

    const storedFieldTypes = this.getStoredFieldTypes();
    if (storedFieldTypes.length > 0) {
      if (!storedFieldTypes.includes(this.fieldType)) {
        return null;
      }
      devLog('[FormDetector] getDetectedFieldType:', this.fieldType, '(stored data-av-field-type)');
      return this.fieldType;
    }

    return this.claimsClickedField() ? this.fieldType : null;
  }

  /**
   * The field of the form the clicked element is, such as `emailField`, or null when it is none of them.
   */
  public getClickedField(): string | null {
    const clickedElements = this.getClickedElements();
    const clicked = Object.entries(this.getForm() ?? {}).find(([, field]) => clickedElements.includes(field as HTMLElement));
    return clicked ? clicked[0] : null;
  }

  /**
   * Whether the clicked field is one of {@link sharedFields}. A field that is not shared belongs to the first form type that claims it.
   */
  public isSharedField(): boolean {
    if (this.sharedFields.length === 0) {
      return false;
    }
    const clickedField = this.getClickedField();
    return this.sharedFields.some(name => name === clickedField);
  }

  /**
   * Whether the clicked element is a field this detector fills. Only asked for a clicked element without a stored field type.
   */
  protected abstract claimsClickedField(): boolean;

  /**
   * Detect the fields of this form type in the given wrapper, or in the whole document without one.
   */
  protected abstract detectFormFields(wrapper: HTMLElement | null): TFields;

  /**
   * The fields of the form around the clicked element, or of the whole document without one; detected once per detector.
   */
  protected detectForm(): TFields {
    this.detectedForm ??= this.detectFormFields(this.getFormWrapper());
    return this.detectedForm;
  }

  /**
   * Whether field searches reject fields with opacity 0. Not once the user clicked a field: its form may still be fading in.
   */
  protected get checksOpacity(): boolean {
    return this.clickedElement === null;
  }

  /**
   * The elements that stand for the clicked field: the element itself, the input it wraps and the hosts that describe that input.
   */
  protected getClickedElements(): HTMLElement[] {
    if (!this.clickedElement) {
      return [];
    }
    const actualElement = this.getActualInputElement(this.clickedElement);
    return [this.clickedElement, actualElement, ...getDescribingHosts(actualElement)].filter((el, index, arr) => arr.indexOf(el) === index);
  }

  /**
   * The field types stored on the clicked field (or the input it wraps) by an earlier detection, as a space-separated list.
   */
  private getStoredFieldTypes(): DetectedFieldType[] {
    if (!this.clickedElement) {
      return [];
    }
    const knownTypes: string[] = Object.values(DetectedFieldType);
    for (const element of [this.clickedElement, this.getActualInputElement(this.clickedElement)]) {
      const stored = (element.getAttribute('data-av-field-type') ?? '').split(' ').filter(type => knownTypes.includes(type)) as DetectedFieldType[];
      if (stored.length > 0) {
        return stored;
      }
    }
    return [];
  }

  /**
   * Get the form wrapper element.
   */
  protected getFormWrapper(): HTMLElement | null {
    return closestAcrossShadow(this.clickedElement, 'form, [role="dialog"]');
  }

  /**
   * Whether the form (or the whole page without one) has too many inputs to scan.
   */
  protected hasTooManyInputs(wrapper: HTMLElement | null): boolean {
    return (wrapper ?? this.document.body).querySelectorAll('input').length > MAX_FORM_INPUTS;
  }

  /**
   * Check if a pattern matches as a whole word or compound word in the given text.
   * Uses word boundaries to avoid false positives.
   *
   * Examples:
   * - "search" matches: "search", "user-search", "searchBox", "search_input"
   * - "search" doesn't match: "research", "searchable" (part of another word)
   *
   * @param text - The text to search in (lowercase).
   * @param pattern - The pattern to search for (lowercase).
   * @returns True if the pattern matches as a whole word/compound word.
   */
  protected matchesWordBoundary(text: string, pattern: string): boolean {
    /*
     * Word boundaries: start of string, space, hyphen, underscore, or transition from lowercase to uppercase
     * Pattern must be:
     * - At the start: "search", "searchbox", "search-box", "search_box"
     * - In the middle: "user-search", "data_search"
     * - At the end: "quick-search"
     * But NOT within another word: "research" (re-search), "birthdate" (date)
     */
    const wordBoundaryPattern = new RegExp(
      `(^|[\\s\\-_]|(?<=[a-z])(?=[A-Z]))${pattern}($|[\\s\\-_]|(?<=[a-z])(?=[A-Z]))`
    );

    return wordBoundaryPattern.test(text);
  }

  /**
   * Check if an input field matches exclusion patterns (search, filter fields).
   * These fields should not trigger autofill even if they match other patterns.
   * Uses whole-word matching to avoid false positives (e.g., "date" shouldn't match "birthdate").
   * @param input - The input element to check.
   * @returns True if the field matches exclusion patterns and should be excluded from autofill.
   */
  private matchesExclusionPatterns(input: HTMLInputElement): boolean {
    /*
     * Explicit credential signals outrank any exclusion patterns, and should not be excluded from autofill.
     */
    if ((input.type ?? input.getAttribute('type') ?? '').toLowerCase() === 'password' || this.hasExplicitAutocomplete(input)) {
      return false;
    }

    /*
     * The `class` attribute is intentionally not checked: utility-CSS frameworks (Tailwind, DaisyUI, etc.) routinely emit
     * tokens like `duration-100`, `outline-none`, `bg-base-100` whose word-boundary parts collide with generic exclusion
     * words ("duration", "access", "settings", ...).
     */
    const patterns = this.exclusionPatternsFor(input);
    return this.getNamingTexts(input).some(text => patterns.some(pattern => this.matchesWordBoundary(text, pattern)));
  }

  /**
   * The exclusion words that apply to the input; a detector can drop words that its input type outranks.
   */
  protected exclusionPatternsFor(_input: HTMLInputElement): string[] {
    return this.exclusionPatterns;
  }

  /**
   * Check if an input matches a field-type-specific exclusion pattern (e.g. TOTP "test").
   * Whole-word matching is used so a pattern like "test" doesn't reject "latest".
   *
   * When an attribute holds both include and exclude terms, the one that comes last decides: so "request_totp_form_password" is
   * handled as a password field and not a 2FA field. When both end at the same place, the longer one decides: "postal code" is
   * no 2FA "code", while "one time password" stays a 2FA field over the excluded "password".
   */
  protected matchesEntryExclude(input: HTMLInputElement, entry: FieldPatternEntry): boolean {
    if (!entry.exclude || entry.exclude.length === 0) {
      return false;
    }

    const autocomplete = readFieldAttribute(input, getDescribingHosts(input), 'data-av-autocomplete', 'autocomplete');
    const texts = [...this.getNamingTexts(input), input.getAttribute('class')?.toLowerCase() ?? '', autocomplete];
    const includes = includeTerms(entry);
    return texts.some(text => {
      const exclude = this.lastWordMatch(text, entry.exclude!);
      const include = this.lastWordMatch(text, includes);
      return exclude.end > include.end || (exclude.end === include.end && exclude.end >= 0 && exclude.start < include.start);
    });
  }

  /**
   * The lowercased texts that name a field for the exclusion checks: its id, name, placeholder, aria-label and `<label for>` text.
   */
  private getNamingTexts(input: HTMLElement): string[] {
    return [input.id, input.getAttribute('name'), input.getAttribute('placeholder'), input.getAttribute('aria-label'), getLabelForText(input)]
      .map(text => text?.toLowerCase() ?? '')
      .filter(text => text.length > 0);
  }

  /**
   * Whether the field, or a host that describes it, carries one of this detector's explicit autocomplete tokens.
   */
  protected hasExplicitAutocomplete(field: HTMLElement): boolean {
    const tokens = readFieldAttribute(field, getDescribingHosts(field), 'data-av-autocomplete', 'autocomplete').split(/\s+/);
    return tokens.some(token => this.explicitAutocompleteTokens.includes(token));
  }

  /**
   * The last whole-word match (any non-alphanumeric is a boundary) of the patterns in the text, the longest one when several end
   * there, or -1 for both when none matches.
   */
  private lastWordMatch(text: string, patterns: string[]): { start: number; end: number } {
    let last = { start: -1, end: -1 };
    for (const pattern of patterns) {
      const regex = new RegExp(`(?<![a-z0-9])${pattern}(?![a-z0-9])`, 'g');
      for (const match of text.matchAll(regex)) {
        const end = match.index + match[0].length;
        if (end > last.end || (end === last.end && match.index < last.start)) {
          last = { start: match.index, end };
        }
      }
    }
    return last;
  }

  /**
   * Check if a field is likely a fake/honeypot field used to prevent autofill.
   * These fields are intentionally hidden from users but present in the DOM.
   * Common patterns:
   * - Fields with "fake" in name/id
   * - Fields with tabindex="-1" (not keyboard accessible)
   * - Fields in containers styled to be invisible
   * - Fields with aria-hidden="true"
   * - Fields with role="presentation"
   * - Honeypot-named fields (honeypot, bot-field, etc.)
   */
  private isLikelyFakeField(input: HTMLElement): boolean {
    const view = this.document.defaultView;

    /*
     * Check for "fake" in name, id, or class
     */
    const name = (input.getAttribute('name') || '').toLowerCase();
    const id = (input.id || '').toLowerCase();
    const className = (typeof input.className === 'string' ? input.className : '').toLowerCase();

    if (name.includes('fake') || id.includes('fake') || className.includes('fake')) {
      return true;
    }

    /*
     * Check for honeypot patterns in name or id
     */
    const honeypotPatterns = ['honeypot', 'bot-field', 'hp-', 'hidden-field', 'bot_check', 'antispam'];
    if (honeypotPatterns.some(pattern => name.includes(pattern) || id.includes(pattern))) {
      return true;
    }

    /*
     * Check for aria-hidden="true" which explicitly marks the field as hidden from assistive tech
     * This is often used for fake fields that shouldn't be interacted with
     */
    if (input.getAttribute('aria-hidden') === 'true') {
      return true;
    }

    /*
     * Check for role="presentation" which indicates the element is for presentation only
     */
    if (input.getAttribute('role') === 'presentation') {
      return true;
    }

    /*
     * Check for tabindex="-1" which indicates field is not meant for user interaction
     * Combined with suspicious positioning or naming
     */
    const tabIndex = input.getAttribute('tabindex');
    if (tabIndex === '-1') {
      /*
       * If tabindex=-1 AND the field is in a hidden container, it's likely fake
       * The visibility check will catch this, but we add extra confirmation
       */
      const parent = input.parentElement;
      if (parent) {
        const parentStyle = view?.getComputedStyle(parent);
        if (parentStyle) {
          const height = parseFloat(parentStyle.height);
          const overflow = parentStyle.overflow;
          if (height === 0 && overflow === 'hidden') {
            return true;
          }
        }
      }
    }

    /*
     * Check for readonly AND hidden combination (sometimes used for fake fields)
     * Note: legitimate readonly fields should be visible, so if it's readonly + not visible, it's suspicious
     */
    if ((input as HTMLInputElement).readOnly) {
      const style = view?.getComputedStyle(input);
      if (style && (style.display === 'none' || style.visibility === 'hidden')) {
        return true;
      }
    }

    return false;
  }

  /**
   * Get the actual input element from a potentially custom element.
   * This handles any element with shadow DOM containing input elements.
   * @param element The element to check (could be a custom element or regular input)
   * @returns The actual input element, or the original element if no nested input is found
   */
  private getActualInputElement(element: HTMLElement): HTMLElement {
    // If it's already an input, return it
    if (element.tagName.toLowerCase() === 'input') {
      return element;
    }

    // Check for shadow DOM input (generic approach)
    const elementWithShadow = element as HTMLElement & { shadowRoot?: ShadowRoot };
    if (elementWithShadow.shadowRoot) {
      const shadowInput = elementWithShadow.shadowRoot.querySelector('input, textarea') as HTMLElement;
      if (shadowInput) {
        return shadowInput;
      }
    }

    // Check for regular child input (non-shadow DOM)
    const childInput = element.querySelector('input, textarea') as HTMLElement;
    if (childInput) {
      return childInput;
    }

    // Return the original element if no nested input found
    return element;
  }

  /**
   * Get every open shadow root below the given search root, reusing the result within this detector.
   * @param root - The root to scan.
   * @returns The reachable shadow roots.
   */
  private getShadowRoots(root: Document | HTMLElement): ShadowRoot[] {
    let shadowRoots = this.shadowRootCache.get(root);
    if (!shadowRoots) {
      shadowRoots = collectShadowRoots(root);
      this.shadowRootCache.set(root, shadowRoots);
    }
    return shadowRoots;
  }

  /**
   * Check if an element and all its parents are visible.
   * This checks for display:none, visibility:hidden, and optionally opacity:0
   * Uses a cache to avoid redundant checks of the same elements.
   *
   * @param element - The element to check
   * @param checkOpacity - Whether to check opacity (default: true). Set to false to allow
   *                       fields with opacity:0 that are used in transition animations.
   */
  protected isElementVisible(element: HTMLElement | null, checkOpacity: boolean = true): boolean {
    if (!element) {
      return false;
    }

    /*
     * Note: We don't cache when checkOpacity is false to avoid returning incorrect results.
     * The cache is only used for the default strict visibility checks.
     */
    if (checkOpacity && this.visibilityCache.has(element)) {
      const cached = this.visibilityCache.get(element)!;
      if (!cached) {
        this.lastHiddenReason = `${describeElement(element)} - cached hidden result from earlier check`;
      }
      return cached;
    }

    let current: HTMLElement | null = element;
    let renderedOnScreenByFixed = false;
    while (current) {
      try {
        const style = this.document.defaultView?.getComputedStyle(current);
        if (!style) {
          // Cache and return true for this element and all its parents
          let parent: HTMLElement | null = current;
          while (parent) {
            if (checkOpacity) {
              this.visibilityCache.set(parent, true);
            }
            parent = parent.parentElement;
          }
          return true;
        }

        /*
         * Always check display:none and visibility:hidden for security.
         * Only opacity:0 is optionally skipped for transition animations.
         */

        // Check for display:none
        if (style.display === 'none') {
          this.lastHiddenReason = `${describeElement(current)} - display:none`;
          // Cache and return false for this element and all its parents
          let parent: HTMLElement | null = current;
          while (parent) {
            if (checkOpacity) {
              this.visibilityCache.set(parent, false);
            }
            parent = parent.parentElement;
          }
          return false;
        }

        // Check for visibility:hidden
        if (style.visibility === 'hidden') {
          this.lastHiddenReason = `${describeElement(current)} - visibility:hidden`;
          // Cache and return false for this element and all its parents
          let parent: HTMLElement | null = current;
          while (parent) {
            if (checkOpacity) {
              this.visibilityCache.set(parent, false);
            }
            parent = parent.parentElement;
          }
          return false;
        }

        // Check opacity:0 only when checkOpacity is true (allows transition animations otherwise)
        if (checkOpacity && parseFloat(style.opacity) === 0) {
          this.lastHiddenReason = `${describeElement(current)} - opacity:0`;
          // Cache and return false for this element and all its parents
          let parent: HTMLElement | null = current;
          while (parent) {
            this.visibilityCache.set(parent, false);
            parent = parent.parentElement;
          }
          return false;
        }

        /*
         * Check if element has zero dimensions using actual rendered size.
         * Only check this for input elements themselves, not their parent containers.
         * Container elements (divs, fieldsets, etc.) may have zero dimensions but contain visible children.
         * This check is primarily to catch fake/honeypot input fields.
         */
        const isInputElement = current.tagName.toLowerCase() === 'input' ||
                               current.tagName.toLowerCase() === 'textarea' ||
                               current.tagName.toLowerCase() === 'select';

        if (isInputElement) {
          const rect = current.getBoundingClientRect();
          const height = parseFloat(style.height);
          const width = parseFloat(style.width);
          const maxHeight = parseFloat(style.maxHeight);
          const maxWidth = parseFloat(style.maxWidth);

          // Only reject if both bounding rect is 0x0 AND has explicit zero-sizing styles
          if (rect.width === 0 && rect.height === 0 &&
              (height === 0 || width === 0 || maxHeight === 0 || maxWidth === 0)) {
            this.lastHiddenReason = `${describeElement(current)} - zero-size input (rect 0x0 with explicit zero sizing)`;
            if (checkOpacity) {
              this.visibilityCache.set(current, false);
            }
            return false;
          }
        }

        /*
         * Check for elements positioned off-screen using absolute/fixed positioning
         * Common technique: position:absolute; left:-9999px or top:-9999px
         */
        if (!renderedOnScreenByFixed && (style.position === 'absolute' || style.position === 'fixed')) {
          const left = parseFloat(style.left);
          const top = parseFloat(style.top);

          // If positioned far off-screen (more than 5000px away)
          if (left < -5000 || top < -5000) {
            this.lastHiddenReason = `${describeElement(current)} - positioned off-screen (position=${style.position}, left=${style.left}, top=${style.top})`;
            let parent: HTMLElement | null = current;
            while (parent) {
              if (checkOpacity) {
                this.visibilityCache.set(parent, false);
              }
              parent = parent.parentElement;
            }
            return false;
          }
        }

        /*
         * Check for CSS clip property that hides the element
         * Note: clip is deprecated but still widely used for hiding elements
         * Example: clip: rect(0,0,0,0)
         */
        const clipValue = style.getPropertyValue('clip');
        if (clipValue && clipValue !== 'auto' && clipValue.includes('0')) {
          // Simple check for clip: rect(0,0,0,0) or similar
          const clipMatch = clipValue.match(/rect\((\d+)[^\d]+(\d+)[^\d]+(\d+)[^\d]+(\d+)\)/);
          if (clipMatch) {
            const [, top, right, bottom, left] = clipMatch.map(Number);
            if (top === 0 && right === 0 && bottom === 0 && left === 0) {
              this.lastHiddenReason = `${describeElement(current)} - clip:rect(0,0,0,0)`;
              let parent: HTMLElement | null = current;
              while (parent) {
                if (checkOpacity) {
                  this.visibilityCache.set(parent, false);
                }
                parent = parent.parentElement;
              }
              return false;
            }
          }
        }

        // Once a fixed element renders on-screen, the offsets of its ancestors no longer matter.
        if (style.position === 'fixed') {
          const rect = current.getBoundingClientRect();
          renderedOnScreenByFixed = rect.left >= -5000 && rect.top >= -5000;
        }
      } catch {
        // If we can't get computed style, cache and return true for this element and all its parents
        let parent: HTMLElement | null = current;
        while (parent) {
          if (checkOpacity) {
            this.visibilityCache.set(parent, true);
          }
          parent = parent.parentElement;
        }
        return true;
      }

      // Crosses open shadow boundaries to find the actual form element.
      current = getComposedParentElement(current) as HTMLElement | null;
    }

    // Cache and return true for the original element
    if (checkOpacity) {
      this.visibilityCache.set(element, true);
    }
    return true;
  }

  /**
   * Find all input/select elements in the form (or the whole document without one) matching the entry and types, best match first.
   */
  protected findAllInputFields(form: HTMLElement | null, entry: FieldPatternEntry, types: string[], excludeElements: HTMLInputElement[] = []): HTMLInputElement[] {
    /*
     * Search the normal DOM plus every open shadow root below it. Web components frequently render
     * the real fields inside their shadow root, where a plain querySelectorAll never reaches.
     * The roots are collected once and reused for both queries below.
     */
    const searchRoot: Document | HTMLElement = form ?? this.document;
    const searchRoots: (Document | ShadowRoot | HTMLElement)[] = [searchRoot, ...this.getShadowRoots(searchRoot)];

    // Query for standard input elements, select elements, and elements with type attributes
    const standardCandidates = searchRoots.flatMap(root => Array.from(root.querySelectorAll<HTMLElement>('input, select, [type]')));

    /*
     * Also consider the custom elements that render inputs inside their shadow root. Every such
     * element is the host of one of the roots collected above.
     */
    const shadowDOMCandidates = this.getShadowRoots(searchRoot)
      .filter(shadowRoot => shadowRoot.querySelector('input, textarea') !== null)
      .map(shadowRoot => shadowRoot.host as HTMLElement);

    // Combine and deduplicate candidates
    const allCandidates = [...standardCandidates, ...shadowDOMCandidates];
    const candidates = allCandidates.filter((el, index, arr) => arr.indexOf(el) === index);

    const matches: { input: HTMLInputElement; score: number }[] = [];
    for (const input of Array.from(candidates)) {
      if (excludeElements.includes(input as HTMLInputElement)) {
        continue;
      }
      const score = this.scoreField(input, entry, types, this.checksOpacity);
      if (score !== null) {
        matches.push({ input: input as HTMLInputElement, score });
      }
    }

    return matches
      .sort((a, b) => a.score - b.score)
      .map(m => m.input);
  }

  /**
   * Whether the element is a field of the given entry and types, regardless of how it ranks against the other fields of its form.
   */
  protected matchesEntry(element: HTMLElement, entry: FieldPatternEntry, types: string[]): boolean {
    return this.scoreField(element, entry, types, false) !== null;
  }

  /**
   * Score how well a candidate matches the entry: -2 for a direct autocomplete or aria-describedby match, -1 for an input of the
   * entry's own type, otherwise the index of the first include term found in its texts (lower is better). Null when it does not match.
   */
  private scoreField(input: HTMLElement, entry: FieldPatternEntry, types: string[], checkOpacity: boolean): number | null {
    const patterns = includeTerms(entry);

    /*
     * Skip fields that match exclusion patterns (search, filter, query fields).
     * These should never trigger autofill, even if they match other patterns.
     */
    if (this.matchesExclusionPatterns(input as HTMLInputElement)) {
      return null;
    }

    /*
     * Skip fields that match this field-type's own exclude list (e.g. "test"
     * for TOTP guards "test-tokenfield" widgets from matching "token").
     */
    if (this.matchesEntryExclude(input as HTMLInputElement, entry)) {
      return null;
    }

    /*
     * Skip fake/honeypot fields (e.g., fields with "fake" in name/id, tabindex="-1", etc.)
     */
    if (this.isLikelyFakeField(input)) {
      return null;
    }

    if (!this.isElementVisible(input, checkOpacity)) {
      return null;
    }

    // Get type from either the element's type property or its type attribute
    const tagName = input.tagName.toLowerCase();
    let type = tagName === 'select'
      ? 'select'
      : (input as HTMLInputElement).type?.toLowerCase() || input.getAttribute('type')?.toLowerCase() || '';

    // Check if element has shadow DOM with input elements (generic detection)
    const elementWithShadow = input as HTMLElement & { shadowRoot?: ShadowRoot };
    const hasShadowDOMInput = elementWithShadow.shadowRoot &&
      elementWithShadow.shadowRoot.querySelector('input, textarea');

    // For elements with shadow DOM, get the type from the actual input inside
    if (hasShadowDOMInput && !type) {
      const shadowInput = elementWithShadow.shadowRoot!.querySelector('input, textarea') as HTMLInputElement;
      if (shadowInput) {
        type = shadowInput.type?.toLowerCase() || 'text';
      }
    }

    // Check if this element should be considered based on type matching
    if (!types.includes(type)) {
      // For shadow DOM elements, allow if we're looking for text and it contains an input
      if (hasShadowDOMInput && types.includes('text') && !type) {
        // This is a shadow DOM element without explicit type, treat as text input
      } else {
        return null;
      }
    }

    // An input of the entry's own type (e.g. <input type="email"> for email) is preferred
    if (entry.inputType && type === entry.inputType) {
      return -1;
    }

    /*
     * Hosts that describe this input (empty unless the input is rendered inside a web component's
     * element's shadow root). Their attributes and slotted labels are treated as the input's own.
     */
    const describingHosts = getDescribingHosts(input);

    /**
     * Check autocomplete attribute for direct field type matching.
     * First check our custom data-av-autocomplete attribute (set by AliasVault when disabling
     * native browser autofill), then fall back to the regular autocomplete attribute.
     */
    const autocomplete = readFieldAttribute(input, describingHosts, 'data-av-autocomplete', 'autocomplete');

    // Direct match on one of the entry's autocomplete tokens (e.g. autocomplete="username")
    const autocompleteTokens = new Set(autocomplete.split(/\s+/).filter(Boolean));
    if (entry.autocomplete?.some(token => autocompleteTokens.has(token))) {
      return -2;
    }

    // Direct match on an aria-describedby id (e.g. aria-describedby="usernameMessage")
    const ariaDescribedById = readFieldAttribute(input, describingHosts, 'aria-describedby');
    if (ariaDescribedById && entry.describedByIds?.some(term => ariaDescribedById.includes(term))) {
      return -2;
    }

    // The field's own texts, its autocomplete and nearby labels, by the first pattern they hold.
    const texts = [...getFieldTexts(input, describingHosts), autocomplete, ...getNearbyLabelTexts(input)];
    const textIndex = patterns.findIndex(pattern => texts.some(text => text.includes(pattern)));
    if (textIndex >= 0) {
      return textIndex;
    }

    // A class name only styles the field, so it ranks after every text match ("street-address-2-field" on an "Address 1" field).
    const classes = [input, ...describingHosts].map(element => element.getAttribute('class')?.toLowerCase() ?? '');
    const classIndex = patterns.findIndex(pattern => classes.some(className => className.includes(pattern)));
    return classIndex >= 0 ? patterns.length + classIndex : null;
  }

  /**
   * Find the input/select element in the form (or the whole document without one) that best matches the entry and types.
   */
  protected findInputField(form: HTMLElement | null, entry: FieldPatternEntry, types: string[], excludeElements: HTMLInputElement[] = []): HTMLInputElement | null {
    const all = this.findAllInputFields(form, entry, types, excludeElements);

    // Filter out parent-child duplicates and fields overlapping with excludeElements
    const filtered = this.filterOutNestedDuplicates(all, excludeElements);

    // Prefer an input of the entry's own type (e.g. <input type="email"> for email)
    if (entry.inputType) {
      const typedMatch = filtered.find(i => (i.type || '').toLowerCase() === entry.inputType);
      if (typedMatch) {
        return typedMatch;
      }
    }
    return filtered.length > 0 ? filtered[0] : null;
  }

  /**
   * The field that repeats the email for confirmation ("Repeat email"), or null without an email field. With `emailEntry` the
   * field must look like an email field too, so a "verification code" field is no confirmation.
   */
  protected findEmailConfirmField(
    form: HTMLElement | null,
    emailField: HTMLInputElement | null,
    confirmEntry: FieldPatternEntry,
    excludeElements: HTMLInputElement[] = [],
    emailEntry?: FieldPatternEntry,
  ): HTMLInputElement | null {
    if (!emailField) {
      return null;
    }
    const candidates = this.filterOutNestedDuplicates(this.findAllInputFields(form, confirmEntry, ['text', 'email'], [emailField, ...excludeElements]));
    return candidates.find(field => !emailEntry || this.matchesEntry(field, emailEntry, ['text', 'email'])) ?? null;
  }

  /**
   * Whether the field's autocomplete token or its own texts (id, name, placeholder, aria-label, label) name it as the entry,
   * without the nearby texts of the fields around it.
   */
  private isNamedAs(field: HTMLInputElement, entry: FieldPatternEntry): boolean {
    const tokens = readFieldAttribute(field, getDescribingHosts(field), 'data-av-autocomplete', 'autocomplete').split(/\s+/);
    const terms = includeTerms(entry);
    return !!entry.autocomplete?.some(token => tokens.includes(token)) || this.getNamingTexts(field).some(text => terms.some(term => text.includes(term)));
  }

  /**
   * Find the birthdate fields in the form: one date field (a tel input on checkouts that want the number keyboard), else
   * separate day, month and year fields.
   */
  protected findBirthdateFields(form: HTMLElement | null, entries: Record<'birthdate' | 'birthDateDay' | 'birthDateMonth' | 'birthDateYear', FieldPatternEntry>, excludeElements: HTMLInputElement[] = []): BirthdateFields {
    /**
     * The tel inputs that match the birth date. One counts by its own texts only: a phone field next to the birth date shares its nearby label.
     */
    const telFields = (): HTMLInputElement[] => this.findAllInputFields(form, entries.birthdate, ['tel'], excludeElements);
    const single = this.findInputField(form, entries.birthdate, ['date', 'text'], excludeElements) ?? telFields().find(field => this.isNamedAs(field, entries.birthdate)) ?? null;
    if (single) {
      return { single, format: detectDateFormat(single), day: null, month: null, year: null };
    }

    const day = this.findInputField(form, entries.birthDateDay, ['text', 'number', 'select'], excludeElements);
    const month = this.findInputField(form, entries.birthDateMonth, ['text', 'number', 'select'], excludeElements);
    const year = this.findInputField(form, entries.birthDateYear, ['text', 'number', 'select'], excludeElements);
    return { single: null, format: DEFAULT_DATE_FORMAT, day, month, year };
  }

  /**
   * The gender or title choice in the form: a select, a group of radio buttons (custom ones with role="radio" first) or a custom
   * dropdown (a button with a listbox) whose options hold a male and a female option, such as "Mr." and "Mrs.", else a text
   * field named by `textEntry`. Only the elements `isAllowed` accepts are looked at, such as those of one address section, and
   * none of `excludeElements` (a country select already claimed as the country).
   */
  protected findGenderChoice(form: HTMLElement | null, textEntry: FieldPatternEntry, excludeElements: HTMLInputElement[] = [], isAllowed: (element: Element) => boolean = () => true): GenderChoice | null {
    const scope = form ?? this.document.body;

    /**
     * Whether the element is allowed, not excluded and visible.
     */
    const isCandidate = (element: HTMLElement): boolean => isAllowed(element) && !(excludeElements as HTMLElement[]).includes(element) && this.isElementVisible(element, false);

    for (const select of Array.from(scope.querySelectorAll('select')).filter(isCandidate)) {
      const options = genderOptions(Array.from(select.options).map(option => [option, [option.text, option.value]]));
      if (options) {
        return { kind: 'select', control: select, options };
      }
    }

    for (const group of Array.from(scope.querySelectorAll<HTMLElement>('[role="radiogroup"]')).filter(isCandidate)) {
      const radios = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]'));
      const options = genderOptions(radios.map(radio => [radio, [radio.getAttribute('title'), radio.getAttribute('aria-label'), radio.getAttribute('value'), radio.textContent, ...labelTexts(radio)]]));
      if (options) {
        return { kind: 'customRadio', control: radios[0], options };
      }
    }

    const radioGroups = new Map<string, HTMLInputElement[]>();
    for (const radio of Array.from(scope.querySelectorAll<HTMLInputElement>('input[type="radio"]'))) {
      // Styled radio buttons are often hidden behind their label. A radio hidden from assistive technology mirrors a custom one.
      if (isAllowed(radio) && radio.getAttribute('aria-hidden') !== 'true' && [radio, ...Array.from(radio.labels ?? [])].some(element => this.isElementVisible(element, false))) {
        radioGroups.set(radio.name, [...(radioGroups.get(radio.name) ?? []), radio]);
      }
    }
    for (const radios of radioGroups.values()) {
      const options = genderOptions(radios.map(radio => [radio, [radio.value, radio.id, radio.getAttribute('aria-label'), ...labelTexts(radio)]]));
      if (options) {
        return { kind: 'radio', control: radios[0], options };
      }
    }

    for (const control of Array.from(scope.querySelectorAll<HTMLElement>('[aria-haspopup="listbox"], [role="combobox"]')).filter(isCandidate)) {
      const listboxId = control.getAttribute('aria-controls') ?? control.getAttribute('aria-owns');
      const listbox = (listboxId ? this.document.getElementById(listboxId) : null) ?? control.parentElement?.querySelector('[role="listbox"]');
      const options = listbox ? genderOptions(Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]')).map(option => [option, [option.getAttribute('title'), option.textContent]])) : null;
      if (options) {
        return { kind: 'listbox', control, options };
      }
    }

    const textField = this.findInputField(form, textEntry, ['text'], excludeElements);
    return textField && isAllowed(textField) ? { kind: 'text', control: textField, options: {} } : null;
  }

  /**
   * Find a field like findInputField, skipping the fields in `claimed`, and add it to them.
   */
  protected claimField(form: HTMLElement | null, entry: FieldPatternEntry, types: string[], claimed: HTMLInputElement[]): HTMLInputElement | null {
    const field = this.findInputField(form, entry, types, claimed);
    if (field) {
      claimed.push(field);
    }
    return field;
  }

  /**
   * Filter out nested duplicates where a parent element and its child are both detected.
   * This happens with custom elements that contain actual input elements.
   * We prefer the innermost actual input element over the parent custom element.
   * Also excludes fields that overlap with already-detected fields.
   */
  protected filterOutNestedDuplicates(fields: HTMLInputElement[], excludeElements: HTMLInputElement[] = []): HTMLInputElement[] {
    if (fields.length === 0) {
      return fields;
    }

    const filtered: HTMLInputElement[] = [];

    for (const field of fields) {
      let shouldInclude = true;

      // Check if this field overlaps with any excluded element
      for (const excluded of excludeElements) {
        // Skip if field is the same as excluded
        if (field === excluded) {
          shouldInclude = false;
          break;
        }

        // Skip if field is a child of excluded element
        if (excluded.contains(field)) {
          shouldInclude = false;
          break;
        }

        // Skip if field is a parent of excluded element
        if (field.contains(excluded)) {
          shouldInclude = false;
          break;
        }

        // Check shadow DOM relationships
        const fieldWithShadow = field as HTMLElement & { shadowRoot?: ShadowRoot };
        const excludedWithShadow = excluded as HTMLElement & { shadowRoot?: ShadowRoot };

        // Skip if excluded element's shadow DOM contains this field
        if (excludedWithShadow.shadowRoot && excludedWithShadow.shadowRoot.contains(field)) {
          shouldInclude = false;
          break;
        }

        // Skip if this field's shadow DOM contains the excluded element
        if (fieldWithShadow.shadowRoot && fieldWithShadow.shadowRoot.contains(excluded)) {
          shouldInclude = false;
          break;
        }

        // Get actual input elements and compare those
        const actualField = this.getActualInputElement(field);
        const actualExcluded = this.getActualInputElement(excluded);

        // Skip if the actual inputs are the same
        if (actualField === actualExcluded) {
          shouldInclude = false;
          break;
        }
      }

      if (!shouldInclude) {
        continue;
      }

      // Check if this field is a parent of any other field in the list
      for (const otherField of fields) {
        if (field !== otherField) {
          // Check if field contains otherField (field is parent)
          if (field.contains(otherField)) {
            shouldInclude = false;
            break;
          }

          // Check if field's shadow DOM contains otherField
          const fieldWithShadow = field as HTMLElement & { shadowRoot?: ShadowRoot };
          if (fieldWithShadow.shadowRoot && fieldWithShadow.shadowRoot.contains(otherField)) {
            shouldInclude = false;
            break;
          }
        }
      }

      if (shouldInclude) {
        // Also check if this field is not already represented by its actual input
        const actualInput = this.getActualInputElement(field);
        if (actualInput !== field) {
          // If the actual input is also in the list, skip the parent
          if (fields.includes(actualInput as HTMLInputElement)) {
            continue;
          }
        }

        filtered.push(field);
      }
    }

    return filtered;
  }
}
