import { FormFiller } from '@/utils/formDetector/FormFiller';
import type { IdentityFillData } from '@/utils/types/messaging/IdentityFill';

import { getIdentityFields } from './IdentityFormDetector';
import { type IdentityFormFields } from './IdentityFormFields';

/** A street with its house number behind it, as "Kerkstraat 12A" or "Hauptstraße 5-7". */
const TRAILING_HOUSE_NUMBER = /^(.*?\D)\s+(\d+)\s*[-/]?\s*([a-z0-9]{0,6})$/i;

/** A street with its house number in front, as "12B Baker Street". */
const LEADING_HOUSE_NUMBER = /^(\d+)\s*([a-z]?)\s+(.+)$/i;

/**
 * The parts of a street address line for a form with a separate house number field, or null when the line has no house number.
 */
export function splitStreetAddress(line: string): { street: string; number: string; addition: string } | null {
  const trimmed = line.trim();
  const trailing = TRAILING_HOUSE_NUMBER.exec(trimmed);
  if (trailing) {
    return { street: trailing[1].trim().replace(/,$/, ''), number: trailing[2], addition: trailing[3] };
  }
  const leading = LEADING_HOUSE_NUMBER.exec(trimmed);
  return leading ? { street: leading[3], number: leading[1], addition: leading[2] } : null;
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

    /**
     * Fill one field when it exists, has a value and passed the security check.
     */
    const fill = (field: HTMLInputElement | null, value: string | undefined, optionTexts?: string[]): void => {
      if (field && value && securityResults.get(field) !== false) {
        this.fillSelectOrInput(field, value, optionTexts);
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
    fill(form.postalCodeField, identity.postalCode);
    fill(form.cityField, identity.city);
    fill(form.stateField, identity.state);
    this.fillCountry(identity, fill);
  }

  /**
   * Get all form fields that will be filled.
   */
  protected getAllFormFields(): HTMLElement[] {
    return getIdentityFields(this.form);
  }

  /**
   * Fill the street address: split over the street and house number fields when the form has those, else as its address lines.
   */
  private fillStreetAddress(identity: IdentityFillData, fill: (field: HTMLInputElement | null, value: string | undefined) => void): void {
    const { addressLine1Field, addressLine2Field, houseNumberField, houseNumberAdditionField } = this.form;
    const { addressLine1, addressLine2 } = identity;

    const split = houseNumberField && addressLine1 ? splitStreetAddress(addressLine1) : null;
    if (split) {
      const separator = /^\d/.test(split.addition) ? '-' : '';
      fill(addressLine1Field, split.street);
      fill(houseNumberField, houseNumberAdditionField ? split.number : `${split.number}${separator}${split.addition}`);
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
