import { devLog } from "@/utils/devLogger/DevLogger";
import { describeElement, getLabelForText } from "@/utils/formDetector/FieldDescription";
import { includeTerms } from "@/utils/formDetector/FieldPatterns";
import { FormDetector } from "@/utils/formDetector/FormDetector";
import { DetectedFieldType } from "@/utils/formDetector/FormFields";
import { TotpFormDetector } from "@/utils/formDetector/totp/TotpFormDetector";

import { CombinedLoginContainerHints, CombinedLoginFieldPatterns } from "./LoginFieldPatterns";
import { type LoginFormFields } from "./LoginFormFields";

/** Elements whose id or class marks them as the container of a login form. */
const LOGIN_CONTAINER_SELECTOR = CombinedLoginContainerHints.flatMap(hint => [`[id*="${hint}"]`, `[class*="${hint}"]`]).join(', ');

/** The name fields of a registration form, which only an alias fills. */
export const LOGIN_NAME_FIELDS: (keyof LoginFormFields)[] = ['fullNameField', 'firstNameField', 'lastNameField'];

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
     * Some forms have labels like "Username / Email" (or the same in another language)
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

    const birthdateField = this.findBirthdateFields(wrapper, CombinedLoginFieldPatterns, claimed);
    claim(birthdateField.single, birthdateField.day, birthdateField.month, birthdateField.year);

    const genderField = this.findGenderChoice(wrapper, CombinedLoginFieldPatterns.gender, claimed);
    claim(genderField?.kind === 'select' || genderField?.kind === 'text' ? genderField.control as HTMLInputElement : null);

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
