import { FormFiller } from '@/utils/formDetector/FormFiller';
import { isFieldScrolledOutOfView, isFieldUnobstructed } from '@/utils/security/FieldObstruction';
import type { IdentityFillData } from '@/utils/types/messaging/IdentityFill';

import { getIdentityFields } from './IdentityFormDetector';
import { type IdentityFormFields } from './IdentityFormFields';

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
export class IdentityFormFiller extends FormFiller<IdentityFormFields, IdentityFillData> {
  /**
   * Fill the fields of the form with the given identity. A field without a value in `identity` is left as it is.
   * @param identity The identity values to fill.
   */
  public async fillFields(identity: IdentityFillData): Promise<void> {
    const securityResults = await this.validateFormSecurity();
    const form = this.form;
    const steps: { element: HTMLElement; run: () => void }[] = [];

    /**
     * Whether the field takes a value from the fill: it passed the security check and the page lets the user edit it.
     */
    const isFillable = (field: HTMLInputElement): boolean => !field.disabled && !field.readOnly && securityResults.get(field) !== false;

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

    // An email the user already entered (or filled from an alias) is kept.
    if (form.emailField && form.emailField.value === '') {
      fill(form.emailField, identity.email);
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
    if (genderField && securityResults.get(genderField.control) !== false) {
      steps.push({
        element: genderField.control,
        /** Pick the gender option. */
        run: () => this.fillGender(genderField, identity.gender),
      });
    }

    // Top to bottom like a user, one field at a time, so the page can react in between (a postcode lookup that clears the street).
    steps.sort((a, b) => (a.element.compareDocumentPosition(b.element) & a.element.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    for (const step of steps) {
      step.run();
      await new Promise(resolve => setTimeout(resolve, FIELD_FILL_DELAY_MS));
    }
  }

  /**
   * Fill a field, then blur it the way leaving it does, so a page that checks its fields on blur sees the value (and drops a
   * "this field is required" message). The field the user is in keeps its focus.
   */
  protected override fillSelectOrInput(element: HTMLInputElement | HTMLSelectElement, value: string, optionTexts?: string[]): void {
    super.fillSelectOrInput(element, value, optionTexts);
    const view = element.ownerDocument.defaultView;
    if (view && element.ownerDocument.activeElement !== element) {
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
    fill(this.form.countryField, names[0] ?? identity.countryCode, [identity.countryCode, ...names].filter((text): text is string => !!text));
  }
}
