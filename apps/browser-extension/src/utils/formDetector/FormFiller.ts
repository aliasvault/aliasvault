import { splitIsoDate } from '@aliasvault/client/utilities/DisplayFormat';

import { logFailure } from '@/utils/Diagnostics';
import { CombinedDateOptionPatterns } from '@/utils/formDetector/FieldPatterns';
import { type FormFields } from '@/utils/formDetector/FormFields';
import { type BirthdateFields } from '@/utils/formDetector/shared/BirthdateFields';
import { type GenderChoice } from '@/utils/formDetector/shared/GenderFields';
import { ClickValidator } from '@/utils/security/ClickValidator';
import { isFieldUnobstructed } from '@/utils/security/FieldObstruction';

import type { Gender } from '@aliasvault/models/identity';

/**
 * The texts a month select may use for `month` (1 to 12): its number with and without a leading zero, and its full and
 * three-letter names in every supported language.
 */
export function monthOptionTexts(month: number): string[] {
  const names = CombinedDateOptionPatterns.months.flatMap((monthNames) => [monthNames[month - 1], monthNames[month - 1].substring(0, 3)]);
  return [month.toString().padStart(2, '0'), month.toString(), ...names];
}

/**
 * The option of a select that stands for one of `wanted`, matched on its text first (what the user sees) and its value second.
 * A text or value that starts with a wanted number also counts, so "03 - March" stands for "03". Without such an option, a part
 * of a text such as "NY - New York" counts.
 */
function findSelectOption(select: HTMLSelectElement, wanted: string[]): HTMLOptionElement | undefined {
  const matches = textMatcher(wanted);
  const matchesPart = textMatcher(wanted, true);
  const options = Array.from(select.options);
  return options.find((option) => matches(option.text)) ?? options.find((option) => matches(option.value)) ?? options.find((option) => matchesPart(option.text));
}

/**
 * Whether a text is one of `wanted` (ignoring case and surrounding spaces), read as a whole or by its leading number, and with
 * `byPart` also by one of its parts around a dash ("NY - New York").
 */
function textMatcher(wanted: string[], byPart = false): (text: string) => boolean {
  const wantedLower = wanted.map((text) => text.toLowerCase());
  return (text: string): boolean => {
    const normalized = text.trim().toLowerCase();
    const parts = byPart ? normalized.split(/\s+[-–]\s+/) : [];
    return [normalized, normalized.match(/^\d+/)?.[0] ?? '', ...parts].some(candidate => wantedLower.includes(candidate));
  };
}

/**
 * Click a page element the way a user does, with the pointer and mouse events before the click that custom controls listen to.
 */
function clickElement(element: HTMLElement): void {
  const view = element.ownerDocument.defaultView;
  if (view) {
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      element.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view }));
    }
  }
  element.click();
}

/**
 * Options of one fill.
 */
export type FormFillerOptions = {
  /** The user approved this fill in the safety check window, which the page cannot cover. Skips the page-wide check only. */
  confirmedByUser?: boolean;
};

/**
 * Base class for the filler of one form type (login, card): checks the form for clickjacking before a fill and sets field values
 * the way pages expect. A subclass decides which value goes into which field.
 */
export abstract class FormFiller<TFields extends FormFields, TData> {
  private readonly clickValidator = ClickValidator.getInstance();

  protected readonly triggerInputEvents: (element: HTMLInputElement | HTMLSelectElement, animate?: boolean) => void;

  /**
   * Constructor.
   */
  public constructor(
    protected readonly form: TFields,
    triggerInputEvents: (element: HTMLInputElement | HTMLSelectElement, animate?: boolean) => void,
    private readonly options: FormFillerOptions = {}
  ) {
    /**
     * Trigger input events.
     */
    this.triggerInputEvents = (element: HTMLInputElement | HTMLSelectElement, animate = true) : void => triggerInputEvents(element, animate);
  }

  /**
   * Fill the fields of the form with the given data.
   */
  public abstract fillFields(data: TData): Promise<void>;

  /**
   * Get all form fields that will be filled.
   */
  protected abstract getAllFormFields(): HTMLElement[];

  /**
   * Whether a field passes the per-field check: in the viewport and not covered by another element.
   */
  protected isFieldSafe(field: HTMLElement): boolean {
    return isFieldUnobstructed(field);
  }

  /**
   * Detect potential decoy forms (multiple forms with similar fields). No form type has decoys unless it says so.
   */
  protected detectDecoyForms(): boolean {
    return false;
  }

  /**
   * Validate form security to prevent autofill in potential clickjacking scenarios.
   * This method checks for various attack vectors including:
   * - Page-wide opacity manipulation
   * - Form field obstruction via overlays
   * - Suspicious element positioning
   * - Multiple forms with identical fields (potential decoy attacks)
   *
   * @returns A map of field elements to their security validation result (true = safe, false = unsafe)
   */
  protected async validateFormSecurity(): Promise<Map<HTMLElement, boolean>> {
    const results = new Map<HTMLElement, boolean>();

    try {
      // Skip security validation in test environments where browser APIs may not be available
      if (typeof window === 'undefined' || typeof MouseEvent === 'undefined') {
        // In test environments, mark all fields as safe
        this.getAllFormFields().forEach(field => results.set(field, true));
        return results;
      }

      /*
       * 1. Check page-wide security using ClickValidator (detects body/HTML opacity tricks). Skipped after the user approved
       * this fill in the safety check window: that approval already covers this item on this page, and a page with a filter or
       * reduced opacity on <html>/<body> would otherwise block every fill the window lets through.
       */
      if (!this.options.confirmedByUser) {
        const dummyEvent = new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          clientX: window.innerWidth / 2,
          clientY: window.innerHeight / 2
        });
        // Note: isTrusted is read-only and set by the browser

        const pageWideSecure = await this.clickValidator.validateClick(dummyEvent);
        if (!pageWideSecure) {
          console.warn('[AliasVault Security] Page-wide attack detected - blocking all autofill');
          // Mark all fields as unsafe
          this.getAllFormFields().forEach(field => results.set(field, false));
          return results;
        }
      }

      // 2. Check for suspicious form duplication (decoy attack)
      const hasDecoyForms = this.detectDecoyForms();
      if (hasDecoyForms) {
        console.warn('[AliasVault Security] Multiple suspicious forms detected - blocking all autofill');
        // Mark all fields as unsafe
        this.getAllFormFields().forEach(field => results.set(field, false));
        return results;
      }

      // 3. Check individual form field obstruction and positioning
      const formFields = this.getAllFormFields();
      for (const field of formFields) {
        const isFieldSecure = this.isFieldSafe(field);
        results.set(field, isFieldSecure);

        if (!isFieldSecure) {
          console.warn('[AliasVault Security] Field failed security check (will be skipped):', field);
        }
      }

      return results;
    } catch (error) {
      logFailure('[AliasVault Security] Form security validation error', error);
      // Fail safely - mark all fields as unsafe if validation fails
      this.getAllFormFields().forEach(field => results.set(field, false));
      return results;
    }
  }

  /**
   * Set value on an input element, handling both regular inputs and custom elements with shadow DOM.
   * @param element The element to set the value on
   * @param value The value to set
   */
  protected setElementValue(element: HTMLInputElement | HTMLSelectElement, value: string): void {
    /*
     * Check for shadow DOM first - if found, only set value on the shadow input
     * to avoid duplicate value setting which can cause conflicts.
     */
    if (element.shadowRoot) {
      const shadowInput = element.shadowRoot.querySelector('input, textarea') as HTMLInputElement;
      if (shadowInput) {
        shadowInput.value = value;
        this.triggerInputEvents(shadowInput, false);
        return;
      }
    }

    /*
     * Check for child input (non-shadow DOM) only if element is not already an input.
     * This handles custom wrapper elements.
     */
    if (element.tagName.toLowerCase() !== 'input' && element.tagName.toLowerCase() !== 'select' && element.tagName.toLowerCase() !== 'textarea') {
      const childInput = element.querySelector('input, textarea, select') as HTMLInputElement | HTMLSelectElement;
      if (childInput) {
        childInput.value = value;
        this.triggerInputEvents(childInput, false);
        return;
      }
    }

    /*
     * Default case: set value directly on the element.
     * This handles standard HTML input/select/textarea elements.
     */
    element.value = value;
  }

  /**
   * Pick the option of the gender or title choice that stands for the gender, or write the gender into its text field. A gender
   * without such an option picks nothing.
   */
  protected fillGender(choice: GenderChoice, gender: Gender | undefined): void {
    if (!gender) {
      return;
    }
    if (choice.kind === 'text') {
      this.fillSelectOrInput(choice.control as HTMLInputElement, gender);
      return;
    }

    const option = choice.options[gender];
    if (!option) {
      return;
    }

    // A choice that already shows the gender is left alone, like a select (see isSelectSet).
    const isNativeChosen = (option as HTMLOptionElement).selected || (option as HTMLInputElement).checked;
    if (isNativeChosen || ['aria-checked', 'aria-selected'].some(name => option.getAttribute(name) === 'true')) {
      return;
    }
    switch (choice.kind) {
      case 'select': {
        const select = choice.control as HTMLSelectElement;
        select.value = (option as HTMLOptionElement).value;
        this.triggerInputEvents(select);
        break;
      }
      case 'radio':
        (option as HTMLInputElement).checked = true;
        this.triggerInputEvents(option as HTMLInputElement);
        break;
      case 'customRadio':
        clickElement(option);
        break;
      case 'listbox':
        // A custom dropdown takes a pick the way a user makes it: open it, then click the option.
        if (choice.control.getAttribute('aria-expanded') !== 'true') {
          clickElement(choice.control);
        }
        clickElement(option);
        break;
    }
  }

  /**
   * Fill the birthdate fields with an ISO date ("1990-02-01"): the single field in its format, else the day, month and year fields.
   */
  protected fillBirthdate(fields: BirthdateFields, isoDate: string | undefined): void {
    // The date is split as text: new Date() gives the day before in some time zones.
    const { year, month, day } = splitIsoDate(isoDate);
    if (!year || !month || !day) {
      return;
    }

    const dayText = day.padStart(2, '0');
    const monthText = month.padStart(2, '0');
    if (fields.single) {
      this.fillSelectOrInput(fields.single, fields.format.replace('yyyy', year).replace('mm', monthText).replace('dd', dayText));
      return;
    }
    if (fields.day) {
      this.fillSelectOrInput(fields.day, dayText, [dayText, Number(day).toString()]);
    }
    if (fields.month) {
      this.fillSelectOrInput(fields.month, monthText, monthOptionTexts(Number(month)));
    }
    if (fields.year) {
      this.fillSelectOrInput(fields.year, year);
    }
  }

  /**
   * Set a select to the option that stands for one of `optionTexts`, or an input to `value`, and let the page know.
   * A select without such an option is left as it is.
   */
  protected fillSelectOrInput(element: HTMLInputElement | HTMLSelectElement, value: string, optionTexts: string[] = [value]): void {
    if (this.isSelectSet(element, optionTexts)) {
      return;
    }
    if ('options' in element && element.options) {
      const option = findSelectOption(element, optionTexts);
      if (!option) {
        return;
      }
      element.value = option.value;
    } else {
      this.setElementValue(element, value);
    }
    this.triggerInputEvents(element);
  }

  /**
   * Whether the element is a select that already shows an option of `optionTexts`. It is then left alone: some pages reset
   * other fields, or fail, on a change event for the value they already have.
   */
  protected isSelectSet(element: HTMLInputElement | HTMLSelectElement, optionTexts: string[]): boolean {
    return 'options' in element && !!element.options && this.holdsValue(element, optionTexts);
  }

  /**
   * Whether the select already has an option of `texts` selected, or the input already holds one of them.
   */
  protected holdsValue(element: HTMLInputElement | HTMLSelectElement, texts: string[]): boolean {
    if ('options' in element && element.options) {
      const selected = element.options[element.selectedIndex];
      return !!selected && (textMatcher(texts, true)(selected.text) || textMatcher(texts)(selected.value));
    }
    return textMatcher(texts)(element.value);
  }
}
