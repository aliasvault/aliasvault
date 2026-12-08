import { getDescribingHosts, readFieldAttribute } from '@/utils/formDetector/FieldDescription';
import { type FieldPatternEntry, includeTerms } from '@/utils/formDetector/FieldPatterns';
import { FormDetector } from '@/utils/formDetector/FormDetector';
import { type FormFields } from '@/utils/formDetector/FormFields';

import { type BirthdateFields, DEFAULT_DATE_FORMAT, detectDateFormat } from './BirthdateFields';
import { type GenderChoice, genderOptions, labelTexts } from './GenderFields';

/**
 * Base class for the detectors of forms that ask about a person (registration forms an alias fills, address forms an identity
 * fills): finds their email confirmation, birth date and gender fields.
 */
export abstract class PersonFormDetector<TFields extends FormFields> extends FormDetector<TFields> {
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
  protected isNamedAs(field: HTMLInputElement, entry: FieldPatternEntry): boolean {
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
   * The gender or title choice of the form, found by its male and female options, else its gender text field.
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

    // Custom radio buttons (role="radio") come before native ones, which often only mirror them.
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

    // A custom dropdown: a button with a listbox of options.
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
}
