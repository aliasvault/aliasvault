import { splitIsoDate } from '@aliasvault/client/utilities/DisplayFormat';
import { Gender } from "@aliasvault/models/identity";

import { FormFiller } from "@/utils/formDetector/FormFiller";
import { monthOptionTexts } from "@/utils/formDetector/SelectOptions";

import { CombinedGenderOptionPatterns } from "./LoginFieldPatterns";
import { type LoginFormFields } from "./LoginFormFields";

import type { Credential } from "@aliasvault/models/vault";

/**
 * The year, month (1-12) and day of a birth date.
 */
type BirthDateParts = { year: number; month: number; day: number };

/**
 * Fills a login or registration form with a credential.
 */
export class LoginFormFiller extends FormFiller<LoginFormFields, Credential> {
  /**
   * Fill the fields of the form with the given credential.
   * @param credential The credential to fill the form with.
   */
  public async fillFields(credential: Credential): Promise<void> {
    // Perform security validation to identify safe fields
    const securityResults = await this.validateFormSecurity();

    /*
     * Fill fields sequentially to avoid race conditions and conflicts.
     * Some websites have event handlers that can interfere with parallel filling.
     * Only fill fields that passed security validation.
     */
    await this.fillBasicFields(credential, securityResults);
    await this.fillPasswordFields(credential, securityResults);

    this.fillBirthdateFields(credential);
    this.fillGenderFields(credential);
  }

  /**
   * Get all form fields that will be filled.
   */
  protected getAllFormFields(): HTMLElement[] {
    const fields: HTMLElement[] = [];

    if (this.form.usernameField) {
      fields.push(this.form.usernameField);
    }
    if (this.form.passwordField) {
      fields.push(this.form.passwordField);
    }
    if (this.form.passwordConfirmField) {
      fields.push(this.form.passwordConfirmField);
    }
    if (this.form.emailField) {
      fields.push(this.form.emailField);
    }
    if (this.form.emailConfirmField) {
      fields.push(this.form.emailConfirmField);
    }

    return fields;
  }

  /**
   * Detect potential decoy forms (multiple forms with similar fields).
   */
  protected override detectDecoyForms(): boolean {
    try {
      // Find all forms on the page
      const allForms = Array.from(document.querySelectorAll('form'));

      if (allForms.length <= 1) {
        return false; // Only one form, no decoy risk
      }

      let suspiciousFormCount = 0;

      for (const form of allForms) {
        const hasPasswordField = form.querySelector('input[type="password"]');
        const hasEmailField = form.querySelector('input[type="email"], input[name*="email" i], input[placeholder*="email" i]');
        const hasUsernameField = form.querySelector('input[type="text"], input[name*="user" i], input[placeholder*="user" i]');

        // Count forms with login-like patterns
        if (hasPasswordField && (hasEmailField || hasUsernameField)) {
          const formRect = form.getBoundingClientRect();
          const isVisible = formRect.width > 0 && formRect.height > 0;

          if (isVisible) {
            suspiciousFormCount++;
          }
        }
      }

      // If more than 2 visible login forms, it's suspicious
      if (suspiciousFormCount > 2) {
        console.warn('[AliasVault Security] Multiple login forms detected:', suspiciousFormCount);
        return true;
      }

      return false;
    } catch (error) {
      console.warn('[AliasVault Security] Decoy form detection error:', error);
      return false; // Don't block on detection errors
    }
  }

  /**
   * Fill the basic fields of the form.
   * @param credential The credential to fill the form with.
   * @param securityResults Security validation results for each field.
   */
  private async fillBasicFields(credential: Credential, securityResults: Map<HTMLElement, boolean>): Promise<void> {
    if (this.form.usernameField && securityResults.get(this.form.usernameField) !== false) {
      if (credential.Username) {
        await this.fillTextFieldWithTyping(this.form.usernameField, credential.Username);
      } else if (credential.Alias?.Email && !this.form.emailField) {
        /*
         * If current form has no email field AND the credential has an email
         * then we can assume the email should be used as the username.
         *
         * This applies to the usecase where the credential only has email/password
         * (no explicit username) and the login form uses a username field for the
         * email/login identifier.
         */
        await this.fillTextFieldWithTyping(this.form.usernameField, credential.Alias.Email);
      }
    }

    if (this.form.emailField && (credential.Alias?.Email !== undefined || credential.Username !== undefined) && securityResults.get(this.form.emailField) !== false) {
      if (credential.Alias?.Email) {
        await this.fillTextFieldWithTyping(this.form.emailField, credential.Alias.Email);
      } else if (credential.Username && !this.form.usernameField) {
        /*
         * If current form has no username field AND the credential has a username
         * then we can assume the username should be used as the email.
         *
         * This applies to the usecase where the AliasVault credential was imported
         * from a previous password manager that only had username/password fields
         * or where the user manually created a credential with only a username/password.
         */
        await this.fillTextFieldWithTyping(this.form.emailField, credential.Username);
      }
    }

    if (this.form.emailConfirmField && credential.Alias?.Email && securityResults.get(this.form.emailConfirmField) !== false) {
      await this.fillTextFieldWithTyping(this.form.emailConfirmField, credential.Alias.Email);
    }

    if (this.form.fullNameField && credential.Alias?.FirstName && credential.Alias?.LastName) {
      this.setElementValue(this.form.fullNameField, `${credential.Alias.FirstName} ${credential.Alias.LastName}`);
      this.triggerInputEvents(this.form.fullNameField);
    }

    if (this.form.firstNameField && credential.Alias?.FirstName) {
      this.setElementValue(this.form.firstNameField, credential.Alias.FirstName);
      this.triggerInputEvents(this.form.firstNameField);
    }

    if (this.form.lastNameField && credential.Alias?.LastName) {
      this.setElementValue(this.form.lastNameField, credential.Alias.LastName);
      this.triggerInputEvents(this.form.lastNameField);
    }
  }

  /**
   * Fill a text field with character-by-character typing to better simulate human input.
   *
   * @param field The text field to fill.
   * @param text The text to fill the field with.
   */
  private async fillTextFieldWithTyping(field: HTMLInputElement, text: string): Promise<void> {
    const actualInput = this.findActualInputElement(field, 'input, textarea');
    await this.typeTextIntoField(actualInput, text);
    this.triggerInputEvents(actualInput, true);
  }

  /**
   * Fill password fields sequentially to avoid visual conflicts.
   * First fills the main password field, then the confirm field if present.
   * @param credential The credential containing the password.
   * @param securityResults Security validation results for each field.
   */
  private async fillPasswordFields(credential: Credential, securityResults: Map<HTMLElement, boolean>): Promise<void> {
    if (!credential.Password) {
      return;
    }

    // Fill main password field first (only if it passed security check)
    if (this.form.passwordField && securityResults.get(this.form.passwordField) !== false) {
      await this.fillPasswordField(this.form.passwordField, credential.Password);
    }

    // Then fill password confirm field after main field is complete (only if it passed security check)
    if (this.form.passwordConfirmField && securityResults.get(this.form.passwordConfirmField) !== false) {
      await this.fillPasswordField(this.form.passwordConfirmField, credential.Password);
    }
  }

  /**
   * Fill the password field with the given password using character-by-character typing.
   *
   * @param field The password field to fill.
   * @param password The password to fill the field with.
   */
  private async fillPasswordField(field: HTMLInputElement, password: string): Promise<void> {
    const actualInput = this.findActualInputElement(field, 'input[type="password"], input');
    await this.typeTextIntoField(actualInput, password);
    this.triggerInputEvents(actualInput, true);
  }

  /**
   * Find the actual input element, which could be in shadow DOM or a child element.
   * This ensures we only fill one element, avoiding duplicate fills.
   *
   * @param field The field element to search within.
   * @param selector The CSS selector to use for finding inputs.
   * @returns The actual input element to fill.
   */
  private findActualInputElement(field: HTMLInputElement, selector: string): HTMLInputElement {
    // Check for shadow DOM input
    if (field.shadowRoot) {
      const shadowInput = field.shadowRoot.querySelector(selector) as HTMLInputElement;
      if (shadowInput) {
        return shadowInput;
      }
    }

    // Check for child input (non-shadow DOM) only if field is not already an input
    const tagName = field.tagName.toLowerCase();
    if (tagName !== 'input' && tagName !== 'textarea') {
      const childInput = field.querySelector(selector) as HTMLInputElement;
      if (childInput) {
        return childInput;
      }
    }

    return field;
  }

  /**
   * Type text into a field character-by-character with small delays to simulate human typing.
   * Includes protection against websites that clear/reset fields on first interaction.
   *
   * @param field The input field to type into.
   * @param text The text to type.
   */
  private async typeTextIntoField(field: HTMLInputElement, text: string): Promise<void> {
    // Clear the field first without triggering events
    field.value = '';

    // Type each character with a small delay
    for (let i = 0; i < text.length; i++) {
      const expectedValue = text.substring(0, i + 1);
      field.value += text[i];

      // Small delay between characters to simulate human typing
      await new Promise(resolve => setTimeout(resolve, Math.random() * 10 + 10));

      /*
       * Some websites have input event handlers that clear/reset the field
       * (e.g., initialization logic on first interaction, or framework reactivity).
       * After the delay (when handlers have had a chance to run), verify the value
       * and correct it if it was unexpectedly modified.
       */
      if (field.value !== expectedValue) {
        field.value = expectedValue;
      }
    }

    // Final verification: if value doesn't match, set it directly
    if (field.value !== text) {
      field.value = text;
    }
  }

  /**
   * Fill the birthdate fields of the form.
   * @param credential The credential to fill the form with.
   */
  private fillBirthdateFields(credential: Credential): void {
    // We don't use new Date() here on purpose: as in some local time zones it gives the day before.
    const { year, month, day } = splitIsoDate(credential.Alias.BirthDate);
    if (!year) {
      return;
    }

    const birthDate: BirthDateParts = { year: Number(year), month: Number(month), day: Number(day) };

    if (this.form.birthdateField.single) {
      this.fillSingleBirthdateField(birthDate);
    } else {
      this.fillSeparateBirthdateFields(birthDate);
    }
  }

  /**
   * Fill the single birthdate field.
   * @param birthDate The birthdate to fill the form with.
   */
  private fillSingleBirthdateField(birthDate: BirthDateParts): void {
    const day = birthDate.day.toString().padStart(2, '0');
    const month = birthDate.month.toString().padStart(2, '0');
    const year = birthDate.year.toString();

    const formattedDate = this.formatDateString(day, month, year);
    this.form.birthdateField.single!.value = formattedDate;
    this.triggerInputEvents(this.form.birthdateField.single!);
  }

  /**
   * Format the date string based on the format of the birthdate field.
   * @param day The day of the birthdate.
   * @param month The month of the birthdate.
   * @param year The year of the birthdate.
   * @returns The formatted date string.
   */
  private formatDateString(day: string, month: string, year: string): string {
    switch (this.form.birthdateField.format) {
      case 'dd/mm/yyyy': return `${day}/${month}/${year}`;
      case 'mm/dd/yyyy': return `${month}/${day}/${year}`;
      case 'dd-mm-yyyy': return `${day}-${month}-${year}`;
      case 'mm-dd-yyyy': return `${month}-${day}-${year}`;
      case 'yyyy-mm-dd':
      default: return `${year}-${month}-${day}`;
    }
  }

  /**
   * Fill the separate birthdate fields.
   * @param birthDate The birthdate to fill the form with.
   */
  private fillSeparateBirthdateFields(birthDate: BirthDateParts): void {
    this.fillDayField(birthDate);
    this.fillMonthField(birthDate);
    this.fillYearField(birthDate);
  }

  /**
   * Fill the day field.
   * @param birthDate The birthdate to fill the form with.
   */
  private fillDayField(birthDate: BirthDateParts): void {
    if (!this.form.birthdateField.day) {
      return;
    }

    const dayValue = birthDate.day.toString().padStart(2, '0');
    this.fillSelectOrInput(this.form.birthdateField.day, dayValue, [dayValue, birthDate.day.toString()]);
  }

  /**
   * Fill the month field.
   * @param birthDate The birthdate to fill the form with.
   */
  private fillMonthField(birthDate: BirthDateParts): void {
    if (!this.form.birthdateField.month) {
      return;
    }

    this.fillSelectOrInput(this.form.birthdateField.month, birthDate.month.toString().padStart(2, '0'), monthOptionTexts(birthDate.month));
  }

  /**
   * Fill the year field.
   * @param birthDate The birthdate to fill the form with.
   */
  private fillYearField(birthDate: BirthDateParts): void {
    if (!this.form.birthdateField.year) {
      return;
    }

    this.fillSelectOrInput(this.form.birthdateField.year, birthDate.year.toString());
  }

  /**
   * Fill the gender fields of the form.
   * @param credential The credential to fill the form with.
   */
  private fillGenderFields(credential: Credential): void {
    switch (this.form.genderField.type) {
      case 'select':
        this.fillGenderSelect(credential.Alias.Gender as Gender | undefined);
        break;
      case 'radio':
        this.fillGenderRadio(credential.Alias.Gender as Gender | undefined);
        break;
      case 'text':
        this.fillGenderText(credential.Alias.Gender as Gender | undefined);
        break;
    }
  }

  /**
   * Fill the gender select field.
   * @param gender The gender to fill the form with.
   */
  private fillGenderSelect(gender: Gender | undefined): void {
    if (!this.form.genderField.field || !gender) {
      return;
    }

    const selectElement = this.form.genderField.field as HTMLSelectElement;
    const options = Array.from(selectElement.options);
    const genderValues = this.getGenderOptionPatterns(gender);

    const genderOption = options.find(opt =>
      genderValues.includes(opt.value.toLowerCase()) ||
      genderValues.includes(opt.text.toLowerCase())
    );

    if (genderOption) {
      selectElement.value = genderOption.value;
      this.triggerInputEvents(selectElement);
    }
  }

  /**
   * The select option texts and values that match a gender; any unknown gender matches the "other" options.
   * @param gender The gender to match.
   */
  private getGenderOptionPatterns(gender: Gender): string[] {
    switch (gender) {
      case Gender.Male:
        return CombinedGenderOptionPatterns.male;
      case Gender.Female:
        return CombinedGenderOptionPatterns.female;
      default:
        return CombinedGenderOptionPatterns.other;
    }
  }

  /**
   * Fill the gender radio fields.
   * @param gender The gender to fill the form with.
   */
  private fillGenderRadio(gender: Gender | undefined): void {
    const radioButtons = this.form.genderField.radioButtons;
    if (!radioButtons || !gender) {
      return;
    }

    let selectedRadio: HTMLInputElement | null = null;

    if (gender === Gender.Male && radioButtons.male) {
      radioButtons.male.checked = true;
      selectedRadio = radioButtons.male;
    } else if (gender === Gender.Female && radioButtons.female) {
      radioButtons.female.checked = true;
      selectedRadio = radioButtons.female;
    } else if (gender === Gender.Other && radioButtons.other) {
      radioButtons.other.checked = true;
      selectedRadio = radioButtons.other;
    }

    if (selectedRadio) {
      this.triggerInputEvents(selectedRadio);
    }
  }

  /**
   * Fill the gender text field.
   * @param gender The gender to fill the form with.
   */
  private fillGenderText(gender: Gender | undefined): void {
    if (!this.form.genderField.field || !gender) {
      return;
    }

    const inputElement = this.form.genderField.field as HTMLInputElement;
    inputElement.value = gender;
    this.triggerInputEvents(inputElement);
  }
}
