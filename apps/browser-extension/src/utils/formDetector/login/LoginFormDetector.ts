import { devLog } from "@/utils/devLogger/DevLogger";
import { describeElement, getLabelForText } from "@/utils/formDetector/FieldDescription";
import { CombinedDateLetters, includeTerms } from "@/utils/formDetector/FieldPatterns";
import { FormDetector } from "@/utils/formDetector/FormDetector";
import { DetectedFieldType } from "@/utils/formDetector/FormFields";
import { CombinedGenderOptionPatterns } from "@/utils/formDetector/identity/IdentityFieldPatterns";
import { TotpFormDetector } from "@/utils/formDetector/totp/TotpFormDetector";

import { CombinedLoginContainerHints, CombinedLoginFieldPatterns } from "./LoginFieldPatterns";
import { type LoginFormFields } from "./LoginFormFields";

/** Elements whose id or class marks them as the container of a login form. */
const LOGIN_CONTAINER_SELECTOR = CombinedLoginContainerHints.flatMap(hint => [`[id*="${hint}"]`, `[class*="${hint}"]`]).join(', ');

/** Radio buttons whose name marks them as a gender choice. */
const GENDER_RADIO_SELECTOR = includeTerms(CombinedLoginFieldPatterns.gender).map(term => `input[type="radio"][name*="${term}"]`).join(', ');

/** The name fields of a registration form, which only an alias fills. */
export const LOGIN_NAME_FIELDS: (keyof LoginFormFields)[] = ['fullNameField', 'firstNameField', 'lastNameField'];

/** The format a birthdate field without a format hint gets. */
const DEFAULT_DATE_FORMAT = 'yyyy-mm-dd';

const { day: DAY, month: MONTH, year: YEAR } = CombinedDateLetters;

/** Date format hints ("dd-mm-yyyy", "tt.mm.jjjj") with the order of the date parts they stand for; the hint's separator is kept. */
const DATE_FORMAT_HINTS: [RegExp, string[]][] = [
  [new RegExp(`[${DAY}]{2}([-/.])[${MONTH}]{2}[-/.][${YEAR}]{2}`), ['dd', 'mm', 'yyyy']],
  [new RegExp(`[${MONTH}]{2}([-/.])[${DAY}]{2}[-/.][${YEAR}]{2}`), ['mm', 'dd', 'yyyy']],
  [new RegExp(`[${YEAR}]{2}([-/.])[${MONTH}]{2}[-/.][${DAY}]{2}`), ['yyyy', 'mm', 'dd']],
];

/** Shorter date format hints, for a placeholder that only shows day and month. */
const DATE_PLACEHOLDER_HINTS: [RegExp, string[]][] = [
  [new RegExp(`[${DAY}]{2}([-/.])[${MONTH}]{2}`), ['dd', 'mm', 'yyyy']],
  [new RegExp(`[${MONTH}]{2}([-/.])[${DAY}]{2}`), ['mm', 'dd', 'yyyy']],
];

/**
 * The date format ("dd.mm.yyyy") of the first hint found in the text, or null without one.
 */
function matchDateFormat(text: string, hints: [RegExp, string[]][]): string | null {
  for (const [regex, parts] of hints) {
    const match = regex.exec(text);
    if (match) {
      return parts.join(match[1]);
    }
  }
  return null;
}

/**
 * Detects login and registration forms: the credential fields and the alias identity fields. The 2FA code field of a login
 * form is the {@link TotpFormDetector}'s: no login field may claim it.
 */
export class LoginFormDetector extends FormDetector<LoginFormFields> {
  protected readonly fieldType = DetectedFieldType.Login;

  protected readonly explicitAutocompleteTokens = [CombinedLoginFieldPatterns.username, CombinedLoginFieldPatterns.email, CombinedLoginFieldPatterns.password]
    .flatMap(entry => entry.autocomplete ?? []);

  /** The email and name fields, which an identity fills too. */
  protected override readonly sharedFields: (keyof LoginFormFields)[] = ['emailField', ...LOGIN_NAME_FIELDS];

  /** The 2FA detector for the same clicked element, once needed. */
  private totpDetectorInstance: TotpFormDetector | null = null;

  /**
   * Detect login forms on the page based on the clicked element.
   */
  public containsLoginForm(): boolean {
    let formWrapper = this.getFormWrapper();

    if (formWrapper?.getAttribute('role') === 'dialog') {
      /*
       * If we hit a dialog, try to find a more specific container within it.
       * Try in order: <form>, custom form elements (like faceplate-form), or keep the dialog.
       */
      const standardForm = formWrapper.querySelector('form') as HTMLElement | null;
      const customFormElement = formWrapper.querySelector(LOGIN_CONTAINER_SELECTOR) as HTMLElement | null;

      formWrapper = standardForm ?? customFormElement ?? formWrapper;
    }

    if (!formWrapper) {
      // If no form or dialog found, fallback to document.body
      formWrapper = this.document.body as HTMLElement;
    }

    if (this.hasTooManyInputs(formWrapper)) {
      devLog('[LoginFormDetector] containsLoginForm: false - wrapper', describeElement(formWrapper), 'has too many inputs to be a login form');
      return false;
    }

    // Check if the wrapper contains a password or likely username field before processing.
    const hasPasswordField = this.containsPasswordField(formWrapper);
    const hasUsernameOrEmailField = this.containsLikelyUsernameOrEmailField(formWrapper);

    devLog('[LoginFormDetector] containsLoginForm: wrapper', describeElement(formWrapper), `password=${hasPasswordField} usernameOrEmail=${hasUsernameOrEmailField}`);
    return hasPasswordField || hasUsernameOrEmailField;
  }

  /**
   * The login fields of the form around the clicked field, or null without a (visible) clicked field: a hidden field is never filled.
   */
  public getForm(): LoginFormFields | null {
    return this.clickedElement ? this.detectForm() : null;
  }

  /**
   * Find the email field in the form.
   */
  private findEmailField(form: HTMLElement | null): { primary: HTMLInputElement | null, confirm: HTMLInputElement | null } {
    const emailFields = this.findAllInputFields(form, CombinedLoginFieldPatterns.email, ['text', 'email']);

    /*
     * Filter out parent-child relationships
     */
    const filteredEmailFields = this.filterOutNestedDuplicates(emailFields);

    /*
     * Filter out fields that are more likely to be username fields.
     * Some forms have labels like "Username / Email" or "Gebruikersnaam / e-mailadres"
     * which can match both patterns. We need to check if the label contains BOTH
     * username and email keywords to determine if this is a dual-purpose field.
     */
    const emailFieldsWithoutUsernamePriority = filteredEmailFields.filter(field => {
      const fieldAttributes = `${field.getAttribute('name') ?? ''} ${field.id}`.toLowerCase();
      const labelText = getLabelForText(field);

      /*
       * Check if label contains BOTH username and email patterns (dual-purpose field)
       */
      const labelHasUsername = includeTerms(CombinedLoginFieldPatterns.username).some(pattern =>
        labelText.includes(pattern)
      );
      const labelHasEmail = includeTerms(CombinedLoginFieldPatterns.email).some(pattern =>
        labelText.includes(pattern)
      );

      /*
       * Only filter out if:
       * 1. Label contains BOTH username and email keywords (dual-purpose label)
       * 2. AND the field's name/id contains username pattern but NOT email pattern
       * 3. AND the field is not an <input type="email">, as the username field
       *    detection only looks at text inputs and would not pick it up
       */
      if (labelHasUsername && labelHasEmail && field.type !== 'email') {
        const hasUsernameInNameOrId = includeTerms(CombinedLoginFieldPatterns.username).some(pattern =>
          fieldAttributes.includes(pattern)
        );
        const hasEmailInNameOrId = includeTerms(CombinedLoginFieldPatterns.email).some(pattern =>
          fieldAttributes.includes(pattern)
        );

        if (hasUsernameInNameOrId && !hasEmailInNameOrId) {
          return false;
        }
      }

      return true;
    });

    const primaryEmail = emailFieldsWithoutUsernamePriority[0] ?? null;

    /*
     * Find confirmation email field if primary exists
     * and ensure it's not the same as the primary email field.
     */
    const confirmEmailFields = primaryEmail ? this.findAllInputFields(form, CombinedLoginFieldPatterns.emailConfirm, ['text', 'email'], [primaryEmail]) : [];

    const filteredConfirmFields = this.filterOutNestedDuplicates(confirmEmailFields);
    const confirmEmail = filteredConfirmFields[0] ?? null;

    return {
      primary: primaryEmail,
      confirm: confirmEmail
    };
  }

  /**
   * Find the birthdate fields in the form.
   */
  private findBirthdateFields(form: HTMLElement | null, excludeElements: HTMLInputElement[] = []): LoginFormFields['birthdateField'] {
    // First try to find a single date input
    const singleDateField = this.findInputField(form, CombinedLoginFieldPatterns.birthdate, ['date', 'text'], excludeElements);
    if (singleDateField) {
      const format = form ? this.detectDateFormat(singleDateField) : DEFAULT_DATE_FORMAT;
      return { single: singleDateField, format, day: null, month: null, year: null };
    }

    // Look for separate day/month/year fields
    const dayField = this.findInputField(form, CombinedLoginFieldPatterns.birthDateDay, ['text', 'number', 'select'], excludeElements);
    const monthField = this.findInputField(form, CombinedLoginFieldPatterns.birthDateMonth, ['text', 'number', 'select'], excludeElements);
    const yearField = this.findInputField(form, CombinedLoginFieldPatterns.birthDateYear, ['text', 'number', 'select'], excludeElements);

    return { single: null, format: DEFAULT_DATE_FORMAT, day: dayField, month: monthField, year: yearField };
  }

  /**
   * The format of a single date field, from the format hint in the text around it or else in its placeholder.
   */
  private detectDateFormat(field: HTMLInputElement): string {
    const container = field.closest('div');
    if (!container) {
      return DEFAULT_DATE_FORMAT;
    }

    const elements = [...Array.from(container.getElementsByTagName('label')), ...Array.from(container.getElementsByTagName('span')), container];
    const text = elements.map(element => element.textContent ?? '').join(' ').toLowerCase().replace(/[\s\u00A0]/g, '');
    const placeholder = field.placeholder.toLowerCase().replace(/\s/g, '');
    return matchDateFormat(text, DATE_FORMAT_HINTS) ?? matchDateFormat(placeholder, DATE_PLACEHOLDER_HINTS) ?? DEFAULT_DATE_FORMAT;
  }

  /**
   * Find the gender field in the form.
   */
  private findGenderField(form: HTMLElement | null, excludeElements: HTMLInputElement[] = []): LoginFormFields['genderField'] {
    const genderField = this.findInputField(form, CombinedLoginFieldPatterns.gender, ['select'], excludeElements);

    if (genderField?.tagName.toLowerCase() === 'select') {
      return {
        type: 'select',
        field: genderField
      };
    }

    // Try to find radio buttons
    const radioButtons = form ? form.querySelectorAll<HTMLInputElement>(GENDER_RADIO_SELECTOR) : null;

    if (radioButtons && radioButtons.length > 0) {
      /**
       * Find a radio button by patterns.
       */
      const findRadioByPatterns = (patterns: string[], isOther: boolean = false) : HTMLInputElement | null => {
        return Array.from(radioButtons).find(radio => {
          const attributes = [
            radio.value,
            radio.id,
            radio.name,
            radio.labels?.[0]?.textContent ?? ''
          ].map(attr => attr?.toLowerCase() ?? '');

          // For "other" patterns, skip if it matches male or female patterns
          if (isOther && (
            CombinedGenderOptionPatterns.male.some(pattern => attributes.some(attr => attr.includes(pattern))) ||
            CombinedGenderOptionPatterns.female.some(pattern => attributes.some(attr => attr.includes(pattern)))
          )) {
            return false;
          }

          return patterns.some(pattern =>
            attributes.some(attr => attr.includes(pattern))
          );
        }) ?? null;
      };

      return {
        type: 'radio',
        field: null, // Set to null since we're providing specific mappings
        radioButtons: {
          male: findRadioByPatterns(CombinedGenderOptionPatterns.male),
          female: findRadioByPatterns(CombinedGenderOptionPatterns.female),
          other: findRadioByPatterns(CombinedGenderOptionPatterns.other)
        }
      };
    }

    // Fall back to regular text input
    const textField = this.findInputField(form, CombinedLoginFieldPatterns.gender, ['text'], excludeElements);

    return {
      type: 'text',
      field: textField
    };
  }

  /**
   * Find the password field in a form.
   */
  private findPasswordField(form: HTMLElement | null): { primary: HTMLInputElement | null, confirm: HTMLInputElement | null } {
    const passwordFields = this.filterOutNestedDuplicates(this.findAllInputFields(form, CombinedLoginFieldPatterns.password, ['password']));
    return { primary: passwordFields[0] ?? null, confirm: passwordFields[1] ?? null };
  }

  /**
   * Whether the form contains a password field. Only a fully visible one counts, also after a click.
   */
  private containsPasswordField(wrapper: HTMLElement): boolean {
    return this.findAllInputFields(wrapper, CombinedLoginFieldPatterns.password, ['password']).some(field => this.isElementVisible(field));
  }

  /**
   * Whether the form contains a likely email, username, first name or last name field.
   */
  private containsLikelyUsernameOrEmailField(wrapper: HTMLElement): boolean {
    const textEntries = [CombinedLoginFieldPatterns.username, CombinedLoginFieldPatterns.firstName, CombinedLoginFieldPatterns.lastName];
    return this.findEmailField(wrapper).primary !== null || textEntries.some(entry => this.findInputField(wrapper, entry, ['text']) !== null);
  }

  /**
   * Whether the clicked element is a username, password, email or name field of a login or registration form. The 2FA field is never one.
   */
  protected claimsClickedField(): boolean {
    if (!this.containsLoginForm()) {
      return false;
    }

    // A 2FA field that carries an unambiguous signal of its own outranks the credential field types.
    if (this.totpDetector.isSpecificTotpField()) {
      devLog('[LoginFormDetector] getDetectedFieldType: null - clicked element is a 2FA field', describeElement(this.clickedElement));
      return false;
    }

    const formWrapper = this.getFormWrapper();
    const clickedElements = this.getClickedElements();

    const usernameFields = this.findAllInputFields(formWrapper, CombinedLoginFieldPatterns.username, ['text']);
    if (usernameFields.some(input => clickedElements.includes(input))) {
      devLog('[LoginFormDetector] getDetectedFieldType: username -', describeElement(this.clickedElement));
      return true;
    }

    const passwordField = this.findPasswordField(formWrapper);
    if ([passwordField.primary, passwordField.confirm].some(field => field !== null && clickedElements.includes(field))) {
      devLog('[LoginFormDetector] getDetectedFieldType: password -', describeElement(this.clickedElement));
      return true;
    }

    const emailFields = this.findAllInputFields(formWrapper, CombinedLoginFieldPatterns.email, ['text', 'email']);
    if (emailFields.some(input => clickedElements.includes(input))) {
      devLog('[LoginFormDetector] getDetectedFieldType: email -', describeElement(this.clickedElement));
      return true;
    }

    const clickedField = this.getClickedField();
    if (LOGIN_NAME_FIELDS.some(name => name === clickedField)) {
      devLog('[LoginFormDetector] getDetectedFieldType: name -', describeElement(this.clickedElement));
      return true;
    }

    devLog('[LoginFormDetector] getDetectedFieldType: null - clicked element', describeElement(this.clickedElement),
      'matched no login field type. Candidates in wrapper', describeElement(formWrapper),
      `- username: [${usernameFields.map(f => describeElement(f)).join(', ')}],`,
      `password: [${[passwordField.primary, passwordField.confirm].filter(Boolean).map(f => describeElement(f)).join(', ')}],`,
      `email: [${emailFields.map(f => describeElement(f)).join(', ')}]`);
    return false;
  }

  /**
   * Create a form entry. Fields are found most specific first and never reused.
   */
  protected detectFormFields(wrapper: HTMLElement | null): LoginFormFields {
    const claimed: HTMLInputElement[] = [];

    /**
     * Add the fields that were found to the claimed ones, which the searches below skip.
     */
    const claim = (...fields: (HTMLInputElement | HTMLSelectElement | null)[]): void => {
      claimed.push(...fields.filter(field => field !== null) as HTMLInputElement[]);
    };

    const emailFields = this.findEmailField(wrapper);
    const passwordFields = this.findPasswordField(wrapper);
    claim(emailFields.primary, emailFields.confirm, passwordFields.primary, passwordFields.confirm);

    // The 2FA field is the TOTP detector's: keep it out of the fields found below.
    claim(this.totpDetector.findTotpField(wrapper, claimed));

    const usernameField = this.claimField(wrapper, CombinedLoginFieldPatterns.username, ['text'], claimed);
    const fullNameField = this.claimField(wrapper, CombinedLoginFieldPatterns.fullName, ['text'], claimed);
    const lastNameField = this.claimField(wrapper, CombinedLoginFieldPatterns.lastName, ['text'], claimed);

    /*
     * For login forms (username + password WITHOUT email or confirmation fields),
     * skip firstName detection to avoid matching session fields or other inputs.
     * If there's an email field alongside username, it's likely a registration form.
     */
    const isLikelyLoginForm = usernameField && passwordFields.primary && !emailFields.primary && !emailFields.confirm && !passwordFields.confirm;
    const firstNameField = isLikelyLoginForm ? null : this.claimField(wrapper, CombinedLoginFieldPatterns.firstName, ['text'], claimed);

    const birthdateField = this.findBirthdateFields(wrapper, claimed);
    claim(birthdateField.single, birthdateField.day, birthdateField.month, birthdateField.year);

    const genderField = this.findGenderField(wrapper, claimed);
    claim(genderField.field);

    return {
      form: wrapper as HTMLFormElement,
      emailField: emailFields.primary,
      emailConfirmField: emailFields.confirm,
      usernameField,
      passwordField: passwordFields.primary,
      passwordConfirmField: passwordFields.confirm,
      fullNameField,
      firstNameField,
      lastNameField,
      birthdateField,
      genderField
    };
  }

  /**
   * The 2FA detector for the same clicked element.
   */
  private get totpDetector(): TotpFormDetector {
    this.totpDetectorInstance ??= new TotpFormDetector(this.document, this.clickedElement ?? undefined);
    return this.totpDetectorInstance;
  }
}
