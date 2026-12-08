import { type FormFillerOptions } from '@/utils/formDetector/FormFiller';
import { PersonFormFiller } from '@/utils/formDetector/shared/PersonFormFiller';
import { isFieldScrolledOutOfView, isFieldUnobstructed } from '@/utils/security/FieldObstruction';
import { getDeepActiveElement } from '@/utils/ShadowDom';
import type { IdentityFillData } from '@/utils/types/messaging/IdentityFill';

import { getAddedFields, getIdentityFields } from './IdentityFormDetector';
import { type IdentityFormFields } from './IdentityFormFields';

/**
 * Options of one identity fill.
 */
export type IdentityFormFillerOptions = FormFillerOptions & {
  /** Detect the form again after the fill, so fields the fill made appear (the state select of a picked country) are filled too. */
  redetect?: () => IdentityFormFields | null;
  /** Fill only these fields; the other fields of the form still decide the values, such as the street without its house number. */
  onlyFields?: ReadonlySet<HTMLElement>;
};

/** The pause after each filled field, in which the page can react to it. */
const FIELD_FILL_DELAY_MS = 25;

/** Street lines longer than this are not split. */
const MAX_STREET_LINE_LENGTH = 200;

/** A street followed by its house number, as many European addresses write it, such as "Main Street 12A" or "Main Street 5-7". */
const TRAILING_HOUSE_NUMBER = /^(.*?\D) ((\d+) ?(?:[-/] ?)?([a-z0-9]{0,6}))$/i;

/** A house number followed by its street, such as "12 Main Street" or "221B Baker Street". */
const LEADING_HOUSE_NUMBER = /^((\d+) ?([a-z]?)) (.+)$/i;

/** Countries where the house number comes before the street name, such as "12 Main Street". */
const NUMBER_FIRST_COUNTRIES = new Set(['US', 'CA', 'GB', 'IE', 'AU', 'NZ', 'FR', 'LU', 'MC', 'ZA', 'SG', 'MY', 'PH', 'IN']);

/**
 * A street line split into street name and house number, for a form that asks for them separately.
 */
export type StreetAddressParts = {
  street: string;
  /** Only the digits of the house number, such as "12". */
  number: string;
  /** Whatever follows the digits, such as "A" for "12A" or "7" for "5-7". */
  addition: string;
  /** The full house number as the user wrote it, such as "12A" or "12/3", for a form without an addition field. */
  house: string;
};

/**
 * Split a line where the house number follows the street.
 */
function splitTrailingHouseNumber(line: string): StreetAddressParts | null {
  const match = TRAILING_HOUSE_NUMBER.exec(line);
  return match ? { street: match[1].replace(/,$/, ''), number: match[3], addition: match[4], house: match[2] } : null;
}

/**
 * Split a line where the house number comes before the street.
 */
function splitLeadingHouseNumber(line: string): StreetAddressParts | null {
  const match = LEADING_HOUSE_NUMBER.exec(line);
  return match ? { street: match[4], number: match[2], addition: match[3], house: match[1] } : null;
}

/**
 * Split a street line into street name and house number, or return null when it has no house number.
 * The country decides whether a number before or after the street is tried first.
 */
export function splitStreetAddress(line: string, countryCode?: string): StreetAddressParts | null {
  const normalized = line.trim().replace(/\s+/g, ' ');
  if (normalized.length > MAX_STREET_LINE_LENGTH) {
    return null;
  }
  if (countryCode && NUMBER_FIRST_COUNTRIES.has(countryCode.toUpperCase())) {
    return splitLeadingHouseNumber(normalized) ?? splitTrailingHouseNumber(normalized);
  }
  return splitTrailingHouseNumber(normalized) ?? splitLeadingHouseNumber(normalized);
}

/**
 * The postal code as it fits the field: without spaces when the field is too short for it ("1234AB" in a field of 6).
 */
function fitPostalCode(field: HTMLInputElement | null, postalCode: string | undefined): string | undefined {
  return field && postalCode && field.maxLength > 0 && postalCode.length > field.maxLength ? postalCode.replace(/\s+/g, '') : postalCode;
}

/**
 * The name of a country in the language of the page, or null when the browser does not know it.
 */
function pageLanguageCountryName(countryCode: string): string | null {
  try {
    const language = document.documentElement.lang || navigator.language;
    return new Intl.DisplayNames([language], { type: 'region', fallback: 'none' }).of(countryCode) ?? null;
  } catch {
    return null;
  }
}

/**
 * Fills a name and address form with the identity values the user picked.
 */
export class IdentityFormFiller extends PersonFormFiller<IdentityFormFields, IdentityFillData> {
  /**
   * Constructor.
   */
  public constructor(
    form: IdentityFormFields,
    triggerInputEvents: (element: HTMLInputElement | HTMLSelectElement, animate?: boolean) => void,
    private readonly identityOptions: IdentityFormFillerOptions = {}
  ) {
    super(form, triggerInputEvents, identityOptions);
  }

  /**
   * Fill the fields of the form with the given identity. A field without a value in `identity` is left as it is.
   * @param identity The identity values to fill.
   */
  public async fillFields(identity: IdentityFillData): Promise<void> {
    const securityResults = await this.validateFormSecurity();
    const form = this.form;
    const steps: { element: HTMLElement; run: () => void }[] = [];

    const { onlyFields } = this.identityOptions;

    /**
     * Whether the field takes a value from this fill: it is one of the fields to fill and passed the security check.
     */
    const isIncluded = (field: HTMLElement): boolean => (!onlyFields || onlyFields.has(field)) && securityResults.get(field) !== false;

    /**
     * Whether the field takes a value from the fill, and the page lets the user edit it.
     */
    const isFillable = (field: HTMLInputElement): boolean => !field.disabled && !field.readOnly && isIncluded(field);

    /**
     * Queue one field when it exists, has a value and is fillable.
     */
    const fill = (field: HTMLInputElement | null, value: string | undefined, optionTexts?: string[]): void => {
      if (field && value && isFillable(field)) {
        steps.push({
          element: field,
          /** Fill the field. */
          run: () => this.fillSelectOrInput(field, value, optionTexts),
        });
      }
    };

    // A form with a single name field gets the whole name in it.
    const fullName = [identity.firstName, identity.middleName, identity.lastName].filter(Boolean).join(' ');
    fill(form.fullNameField, fullName);
    fill(form.firstNameField, form.lastNameField || form.fullNameField ? identity.firstName : fullName);
    fill(form.middleNameField, identity.middleName);
    fill(form.lastNameField, identity.lastName);
    fill(form.companyField, identity.company);
    fill(form.phoneField, identity.phone);

    // An email the user already entered (or filled from an alias) is kept, and repeated in an empty confirmation field.
    if (form.emailField && form.emailField.value === '') {
      fill(form.emailField, identity.email);
    }
    if (form.emailConfirmField && form.emailConfirmField.value === '') {
      fill(form.emailConfirmField, form.emailField?.value || identity.email);
    }

    this.fillStreetAddress(identity, fill);
    fill(form.postalCodeField, fitPostalCode(form.postalCodeField, identity.postalCode));
    fill(form.cityField, identity.city);
    fill(form.stateField, identity.state);
    this.fillCountry(identity, fill);

    const birthdateFields = [form.birthdateField.single, form.birthdateField.day, form.birthdateField.month, form.birthdateField.year].filter((field): field is HTMLInputElement => field !== null);
    if (identity.birthDate && birthdateFields.length > 0 && birthdateFields.every(isFillable)) {
      steps.push({
        element: birthdateFields[0],
        /** Fill the birth date fields. */
        run: () => this.fillBirthdate(form.birthdateField, identity.birthDate),
      });
    }
    const genderField = form.genderField;
    if (genderField && isIncluded(genderField.control)) {
      steps.push({
        element: genderField.control,
        /** Pick the gender option. */
        run: () => this.fillGender(genderField, identity.gender),
      });
    }

    // Top to bottom like a user, one field at a time, so the page can react in between (a postcode lookup that clears the street).
    steps.sort((a, b) => (a.element.compareDocumentPosition(b.element) & a.element.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const ownerDocument = steps[0]?.element.ownerDocument;
    const focusedBefore = ownerDocument ? getDeepActiveElement(ownerDocument) as HTMLElement | null : null;
    for (const step of steps) {
      step.run();
      await new Promise(resolve => setTimeout(resolve, FIELD_FILL_DELAY_MS));
    }

    // One more round for the fields the fill made appear, such as the state select of the country it picked.
    const { redetect, ...options } = this.identityOptions;
    const after = steps.length > 0 ? redetect?.() : null;
    const added = after ? getAddedFields(form, after) : null;
    if (after && added && added.size > 0) {
      await new IdentityFormFiller(after, this.triggerInputEvents, { ...options, onlyFields: added }).fillFields(identity);
    }

    // The field the user started from gets its focus back.
    if (ownerDocument?.hasFocus() && focusedBefore?.isConnected && focusedBefore !== ownerDocument.body) {
      focusedBefore.focus({ preventScroll: true });
    }
  }

  /**
   * Fill a field the way the user does: focus it, type and leave it, so a page that reacts to focus, keys or blur (such as a
   * postcode lookup, or a "this field is required" message) sees the value. Without page focus (the fill was confirmed in an
   * extension window) the field gets the blur events only.
   */
  protected override fillSelectOrInput(element: HTMLInputElement | HTMLSelectElement, value: string, optionTexts: string[] = [value]): void {
    if (this.isAlreadySet(element, value, optionTexts)) {
      return;
    }
    const document = element.ownerDocument;
    const view = document.defaultView;
    if (document.hasFocus()) {
      element.focus({ preventScroll: true });
    }
    const isFocused = document.activeElement === element;

    /**
     * Dispatch a key event for the last character of the value, the key a user types last.
     */
    const dispatchKey = (type: 'keydown' | 'keypress' | 'keyup'): void => {
      if (view && element.tagName === 'INPUT') {
        element.dispatchEvent(new view.KeyboardEvent(type, { key: value.slice(-1), bubbles: true, cancelable: true, composed: true }));
      }
    };

    dispatchKey('keydown');
    dispatchKey('keypress');
    super.fillSelectOrInput(element, value, optionTexts);
    dispatchKey('keyup');

    if (isFocused) {
      element.blur();
    } else if (view) {
      element.dispatchEvent(new view.FocusEvent('blur'));
      element.dispatchEvent(new view.FocusEvent('focusout', { bubbles: true }));
    }
  }

  /**
   * Get all form fields that will be filled.
   */
  protected getAllFormFields(): HTMLElement[] {
    return [...getIdentityFields(this.form), ...(this.form.genderField ? [this.form.genderField.control] : [])];
  }

  /**
   * Whether a field passes the per-field check. A field scrolled out of view passes too, so a long checkout fills in one go.
   */
  protected override isFieldSafe(field: HTMLElement): boolean {
    return isFieldScrolledOutOfView(field) || isFieldUnobstructed(field);
  }

  /**
   * Fill the street address: split over the street and house number fields when the form has those, else as its address lines.
   */
  private fillStreetAddress(identity: IdentityFillData, fill: (field: HTMLInputElement | null, value: string | undefined) => void): void {
    const { addressLine1Field, addressLine2Field, houseNumberField, houseNumberAdditionField } = this.form;
    const { addressLine1, addressLine2 } = identity;

    const split = houseNumberField && addressLine1 ? splitStreetAddress(addressLine1, identity.countryCode) : null;
    if (split) {
      // A number input rejects "12A", so it only gets the digits.
      fill(addressLine1Field, split.street);
      fill(houseNumberField, houseNumberAdditionField || houseNumberField?.type === 'number' ? split.number : split.house);
      fill(houseNumberAdditionField, split.addition);
    } else {
      // Without a second address line field, both lines go into the first.
      fill(addressLine1Field, addressLine2Field || !addressLine1 || !addressLine2 ? addressLine1 : `${addressLine1}, ${addressLine2}`);
    }
    fill(addressLine2Field, addressLine2);
  }

  /**
   * Fill the country: a select by its code or one of its names, a text field with its name in the language of the page.
   */
  private fillCountry(identity: IdentityFillData, fill: (field: HTMLInputElement | null, value: string | undefined, optionTexts?: string[]) => void): void {
    const pageName = identity.countryCode ? pageLanguageCountryName(identity.countryCode) : null;
    const names = [pageName, ...(identity.countryNames ?? [])].filter((name): name is string => !!name);
    const texts = [identity.countryCode, ...names].filter((text): text is string => !!text);

    // A country that is already set is left alone, also in a text field: some checkouts reset the address, or fail, when it is set again.
    if (this.form.countryField && this.holdsValue(this.form.countryField, texts)) {
      return;
    }
    fill(this.form.countryField, names[0] ?? identity.countryCode, texts);
  }
}
