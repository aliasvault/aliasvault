import { devLog } from '@/utils/devLogger/DevLogger';
import { CardFormDetector, getCardFields } from '@/utils/formDetector/card/CardFormDetector';
import { describeElement, getDescribingHosts, readFieldAttribute } from '@/utils/formDetector/FieldDescription';
import { CombinedFieldExclusionPatterns, type FieldPatternEntry } from '@/utils/formDetector/FieldPatterns';
import { FormDetector } from '@/utils/formDetector/FormDetector';
import { DetectedFieldType } from '@/utils/formDetector/FormFields';
import { CombinedLoginFieldPatterns } from '@/utils/formDetector/login/LoginFieldPatterns';
import { type BirthdateFields, DEFAULT_DATE_FORMAT } from '@/utils/formDetector/shared/BirthdateFields';
import { CombinedBirthdateFieldPatterns, CombinedPersonFieldPatterns } from '@/utils/formDetector/shared/PersonFieldPatterns';

import { CombinedCheckoutWords, CombinedIdentityFieldExclusionPatterns, CombinedIdentityFieldPatterns, CombinedIdentityUsernameExclusionPatterns } from './IdentityFieldPatterns';
import { type IdentityFormFields } from './IdentityFormFields';

/** The name of an input field in {@link IdentityFormFields}. */
type IdentityFieldName = Exclude<keyof IdentityFormFields, 'form' | 'genderField' | 'birthdateField'>;

/** The fields of a form found by {@link IdentityFormDetector.claimFields}. */
type ClaimedFields = Omit<IdentityFormFields, 'form' | 'genderField'>;

/** Birthdate fields that were not found. */
const NO_BIRTHDATE_FIELDS: BirthdateFields = { single: null, format: DEFAULT_DATE_FORMAT, day: null, month: null, year: null };

/** How many levels above its form a checkout may keep its other forms, such as an email form next to the address form. */
const MAX_CHECKOUT_FORM_DEPTH = 3;

/** Input types a house number or postal code input can have. */
const NUMERIC_INPUT_TYPES = ['text', 'tel', 'number'];

/**
 * Each identity field with its entry and the input types it is searched in, in the order the fields are claimed. A field with
 * more specific words comes before the field whose words it also holds: "street number" before "street", the postal code before
 * the street ("address" is in the name or class of many postal code fields), "company name" and every other field before the
 * first name, which matches a bare "name".
 */
const IDENTITY_FIELD_SEARCHES: [IdentityFieldName, FieldPatternEntry, string[]][] = [
  ['emailField', CombinedIdentityFieldPatterns.email, ['text', 'email']],
  ['middleNameField', CombinedIdentityFieldPatterns.middleName, ['text']],
  ['lastNameField', CombinedIdentityFieldPatterns.lastName, ['text']],
  ['fullNameField', CombinedIdentityFieldPatterns.fullName, ['text']],
  ['companyField', CombinedIdentityFieldPatterns.company, ['text']],
  ['houseNumberAdditionField', CombinedIdentityFieldPatterns.houseNumberAddition, ['text']],
  ['houseNumberField', CombinedIdentityFieldPatterns.houseNumber, NUMERIC_INPUT_TYPES],
  ['postalCodeField', CombinedIdentityFieldPatterns.postalCode, NUMERIC_INPUT_TYPES],
  ['addressLine2Field', CombinedIdentityFieldPatterns.addressLine2, ['text']],
  ['addressLine1Field', CombinedIdentityFieldPatterns.addressLine1, ['text']],
  ['cityField', CombinedIdentityFieldPatterns.city, ['text']],
  ['countryField', CombinedIdentityFieldPatterns.country, ['text', 'select']],
  ['stateField', CombinedIdentityFieldPatterns.state, ['text', 'select']],
  ['phoneField', CombinedIdentityFieldPatterns.phone, NUMERIC_INPUT_TYPES],
  ['firstNameField', CombinedIdentityFieldPatterns.firstName, ['text']],
];

/** Every input field of an identity form: the searched ones, and the email confirmation, which is found with the email. */
const INPUT_FIELD_NAMES: IdentityFieldName[] = [...IDENTITY_FIELD_SEARCHES.map(([name]) => name), 'emailConfirmField'];

/** The fields a user starts an address form with. Only these open the popup on focus; the other fields show just the icon. */
const IDENTITY_TRIGGER_FIELDS: IdentityFieldName[] = ['emailField', 'fullNameField', 'firstNameField', 'lastNameField', 'addressLine1Field'];

/** The fields an address section has once; a second one is another section, such as a billing address next to the delivery address. */
const SECTION_FIELDS: IdentityFieldName[] = ['fullNameField', 'firstNameField', 'lastNameField', 'addressLine1Field', 'houseNumberField', 'postalCodeField', 'cityField'];

/** The fields that do not make an element part of an address section, such as an email field below a delivery and a billing address. */
const CONTACT_FIELDS: IdentityFieldName[] = ['emailField', 'phoneField'];

/** An identity field of the form with the field it is. */
type ClassifiedField = { element: HTMLInputElement; name: IdentityFieldName };

/**
 * Whether the fields make an address form: three different fields, with a postal code or street among them.
 */
function isAddressForm(names: IdentityFieldName[]): boolean {
  const distinct = new Set(names);
  return distinct.size >= 3 && (distinct.has('postalCodeField') || distinct.has('addressLine1Field'));
}

/** The first name words without the generic "name", to tell a first name field marked as a full name. */
const FIRST_NAME_WORDS: FieldPatternEntry = { include: { specific: CombinedIdentityFieldPatterns.firstName.include.specific } };

/**
 * The inputs and selects among and inside the elements.
 */
function inputsIn(elements: Element[]): HTMLInputElement[] {
  return elements.flatMap(element => [element, ...Array.from(element.querySelectorAll('input, select'))]).filter(element => element.matches('input, select')) as HTMLInputElement[];
}

/**
 * The input fields found by {@link IdentityFormDetector.claimFields}.
 */
function claimedInputs(fields: ClaimedFields): HTMLInputElement[] {
  return INPUT_FIELD_NAMES.map(name => fields[name]).filter((field): field is HTMLInputElement => field !== null);
}

/**
 * The address sections of a form with more than one, such as a delivery and a billing address, or null. The sections are made
 * of the children of the lowest element whose children hold two address forms: in page order, a child that repeats a
 * {@link SECTION_FIELDS} field of the section before it starts a new one. A child with only contact fields is in no section.
 */
function splitSections(root: Element, classified: ClassifiedField[]): { container: Element; sections: Element[][] } | null {
  /**
   * The identity fields inside the element.
   */
  const namesIn = (element: Element): IdentityFieldName[] => classified.filter(field => element.contains(field.element)).map(field => field.name);

  /**
   * The section fields among the names.
   */
  const sectionNames = (names: IdentityFieldName[]): IdentityFieldName[] => names.filter(name => SECTION_FIELDS.includes(name));

  /**
   * Whether a section field appears twice in the element.
   */
  const repeatsField = (element: Element): boolean => {
    const names = sectionNames(namesIn(element));
    return new Set(names).size < names.length;
  };

  for (let container: Element | undefined = root; container && repeatsField(container); container = Array.from(container.children).find(repeatsField)) {
    const groups: { children: Element[]; names: IdentityFieldName[] }[] = [];
    for (const child of Array.from(container.children)) {
      const names = namesIn(child);
      if (names.every(name => CONTACT_FIELDS.includes(name))) {
        continue;
      }
      const current = groups.at(-1);
      if (current && !sectionNames(names).some(name => current.names.includes(name))) {
        current.children.push(child);
        current.names.push(...names);
      } else {
        groups.push({ children: [child], names });
      }
    }

    // A group that is no address form on its own, such as a misread field, belongs to the section before it.
    const sections: { children: Element[]; names: IdentityFieldName[] }[] = [];
    for (const group of groups) {
      const previous = sections.at(-1);
      if (isAddressForm(group.names) || !previous) {
        sections.push(group);
      } else {
        previous.children.push(...group.children);
        previous.names.push(...group.names);
      }
    }

    const addressSections = sections.filter(section => isAddressForm(section.names));
    if (addressSections.length >= 2) {
      return { container, sections: addressSections.map(section => section.children) };
    }
  }
  return null;
}

/** The autocomplete section tokens that mark a field as part of a shipping or billing address. */
const ADDRESS_SECTION_TOKENS = ['shipping', 'billing'];

/**
 * Whether the autocomplete token of the field marks it as part of a shipping or billing address, such as "shipping given-name".
 */
function hasAddressSectionToken(field: HTMLElement): boolean {
  return readFieldAttribute(field, getDescribingHosts(field), 'data-av-autocomplete', 'autocomplete').split(/\s+/).some(token => ADDRESS_SECTION_TOKENS.includes(token));
}

/** The elements whose text tells a checkout step: its buttons and headings. */
const CHECKOUT_TEXT_SELECTOR = 'button, [role="button"], input[type="submit"], input[type="button"], h1, h2, h3, h4, h5, h6, legend';

/**
 * Whether the form asks a name, which the email step of a checkout (that doubles as the shop's login) does not.
 */
function asksName(form: IdentityFormFields): boolean {
  return form.fullNameField !== null || form.firstNameField !== null || form.lastNameField !== null;
}

/**
 * The lowest element that holds all the elements, or null when there is none (such as fields in different shadow roots).
 */
function commonAncestor(elements: Element[]): Element | null {
  let ancestor = elements[0]?.parentElement ?? null;
  while (ancestor && !elements.every(element => ancestor?.contains(element))) {
    ancestor = ancestor.parentElement;
  }
  return ancestor;
}

/** A field an autocomplete token can name: an identity field, or the birth date, which is searched apart. */
type NamedField = IdentityFieldName | 'birthdateField';

/** The autocomplete tokens of the birth date fields ("bday", "bday-day", ...). */
const BIRTHDATE_AUTOCOMPLETE_TOKENS = Object.values(CombinedBirthdateFieldPatterns).flatMap(entry => entry.autocomplete ?? []);

/**
 * The field named by the autocomplete token of the element, such as `cityField` for "billing address-level2", or null.
 */
function autocompleteFieldName(element: HTMLElement): NamedField | null {
  const tokens = readFieldAttribute(element, getDescribingHosts(element), 'data-av-autocomplete', 'autocomplete').split(/\s+/);
  if (tokens.some(token => BIRTHDATE_AUTOCOMPLETE_TOKENS.includes(token))) {
    return 'birthdateField';
  }
  return IDENTITY_FIELD_SEARCHES.find(([, entry]) => entry.autocomplete?.some(token => tokens.includes(token)))?.[0] ?? null;
}

/**
 * Whether a field whose autocomplete token names the field `named` (or none) may be the field `name`. Dutch shops often mark
 * the house number as address line 2, so the house number words win over that token.
 */
function isClaimableAs(named: NamedField | null, name: IdentityFieldName): boolean {
  return named === null || named === name || (named === 'addressLine2Field' && (name === 'houseNumberField' || name === 'houseNumberAdditionField'));
}

/**
 * The field the autocomplete token of each element names, read once for the many searches of one scan.
 */
function autocompleteFieldNames(elements: HTMLInputElement[]): Map<HTMLInputElement, NamedField | null> {
  return new Map(elements.map(element => [element, autocompleteFieldName(element)]));
}

/**
 * The identity fields found in a form, the birthdate fields included.
 */
export function getIdentityFields(form: IdentityFormFields | null): HTMLInputElement[] {
  if (!form) {
    return [];
  }
  const { single, day, month, year } = form.birthdateField;
  return [...INPUT_FIELD_NAMES.map(name => form[name]), single, day, month, year].filter((field): field is HTMLInputElement => field !== null);
}

/**
 * The fields of `after` that `before` does not have, such as the state select a page shows once its country is picked.
 */
export function getAddedFields(before: IdentityFormFields, after: IdentityFormFields): IdentityFormFields {
  const known = new Set<HTMLElement>([...getIdentityFields(before), ...(before.genderField ? [before.genderField.control] : [])]);
  const added: IdentityFormFields = { ...after };
  for (const name of INPUT_FIELD_NAMES) {
    if (known.has(added[name] as HTMLElement)) {
      added[name] = null;
    }
  }
  const { single, day, month, year } = after.birthdateField;
  if ([single, day, month, year].some(field => field !== null && known.has(field))) {
    added.birthdateField = NO_BIRTHDATE_FIELDS;
  }
  if (after.genderField && known.has(after.genderField.control)) {
    added.genderField = null;
  }
  return added;
}

/**
 * Detects name and address forms, such as the shipping address of a checkout.
 */
export class IdentityFormDetector extends FormDetector<IdentityFormFields> {
  protected readonly fieldType = DetectedFieldType.Identity;

  protected readonly explicitAutocompleteTokens = IDENTITY_FIELD_SEARCHES.flatMap(([, entry]) => entry.autocomplete ?? []);

  protected override readonly exclusionPatterns = [...CombinedFieldExclusionPatterns, ...CombinedIdentityFieldExclusionPatterns];

  /** The exclusion words plus the username words, for an input that is no email input. */
  private readonly exclusionPatternsWithUsername = [...this.exclusionPatterns, ...CombinedIdentityUsernameExclusionPatterns];

  /** The email and name fields, which an alias fills too. */
  protected override readonly sharedFields: IdentityFieldName[] = ['emailField', 'emailConfirmField', 'fullNameField', 'firstNameField', 'middleNameField', 'lastNameField'];

  /** The form around the clicked element, once found. */
  private checkoutWrapper: HTMLElement | null | undefined;

  /** Whether the form is a checkout step, once found. */
  private checkout: boolean | undefined;

  /**
   * Whether the form asks for an address: its street, postal code or city field is named by an autocomplete token, one of its
   * fields is marked as part of a shipping or billing address (such as "shipping given-name", before a lookup shows the address
   * fields), it has a postal code field next to a street or city field, or it is an address form by {@link isAddressForm}. A
   * checkout step that asks a name and an email or phone number before the address counts too. A form with only name fields
   * is a registration form, which an alias fills.
   */
  public containsIdentityForm(): boolean {
    const form = this.getForm();
    const { addressLine1Field, postalCodeField, cityField } = form;
    if ([addressLine1Field, postalCodeField, cityField].some(field => field !== null && this.hasExplicitAutocomplete(field))) {
      return true;
    }
    if (getIdentityFields(form).some(hasAddressSectionToken)) {
      return true;
    }
    if ((postalCodeField !== null && (addressLine1Field !== null || cityField !== null)) || isAddressForm(IDENTITY_FIELD_SEARCHES.map(([name]) => name).filter(name => form[name] !== null))) {
      return true;
    }
    return asksName(form) && (form.emailField !== null || form.phoneField !== null) && this.isCheckout();
  }

  /**
   * Whether the form is a checkout step: a button or heading of the form, or the page path, holds a checkout word (such as
   * "Continue to payment"), and the form has no visible password field, which would make it a registration.
   */
  public isCheckout(): boolean {
    if (this.checkout === undefined) {
      const scope = this.getFormWrapper() ?? commonAncestor(getIdentityFields(this.getForm()));
      const texts = Array.from(scope?.querySelectorAll<HTMLElement>(CHECKOUT_TEXT_SELECTOR) ?? []).map(element => element.tagName === 'INPUT' ? (element as HTMLInputElement).value : element.textContent ?? '');
      texts.push((this.document.location?.pathname ?? '').replace(/[^\p{L}]+/gu, ' '));
      const hasCheckoutWord = texts.some(text => CombinedCheckoutWords.some(word => this.matchesWordBoundary(text.toLowerCase(), word)));
      this.checkout = hasCheckoutWord && !this.hasVisiblePasswordField(scope ?? this.document.body);
      devLog('[IdentityFormDetector] isCheckout:', this.checkout, '-', describeElement(scope));
    }
    return this.checkout;
  }

  /**
   * Whether the clicked field is an email or name field an alias fills too. On a checkout that asks a name it is the identity's
   * alone; the email step of a checkout keeps the logins, as it doubles as the shop's login.
   */
  public override isSharedField(): boolean {
    return super.isSharedField() && !(this.isCheckout() && asksName(this.getForm()));
  }

  /**
   * The identity fields of the form around the clicked element, or of the whole document without one.
   */
  public getForm(): IdentityFormFields {
    return this.detectForm();
  }

  /**
   * The exclusion words of the input: an email input named "username" (a Magento checkout's guest email) is still an email field.
   */
  protected override exclusionPatternsFor(input: HTMLInputElement): string[] {
    return (input.type ?? input.getAttribute('type') ?? '').toLowerCase() === 'email' ? this.exclusionPatterns : this.exclusionPatternsWithUsername;
  }

  /**
   * Whether the clicked field is one of {@link IDENTITY_TRIGGER_FIELDS}.
   */
  public isTriggerField(): boolean {
    const clickedField = this.getClickedField();
    return IDENTITY_TRIGGER_FIELDS.some(name => name === clickedField);
  }

  /**
   * The form around the clicked element. A checkout that puts its email field in a form of its own next to the address fields
   * (in another form or in none) is one form here, so its email field offers the identity and is filled with the address.
   */
  protected override getFormWrapper(): HTMLElement | null {
    if (this.checkoutWrapper !== undefined) {
      return this.checkoutWrapper;
    }

    const form = super.getFormWrapper();
    this.checkoutWrapper = form;
    let ancestor = form?.parentElement ?? null;
    for (let level = 0; ancestor && level < MAX_CHECKOUT_FORM_DEPTH; level++, ancestor = ancestor.parentElement) {
      if (Array.from(ancestor.querySelectorAll('input:not([type="hidden"]), select')).some(input => !form?.contains(input))) {
        // Next to a login form, the email field is the login's; a password field that waits hidden for a known email does not count.
        const isCheckout = !this.hasVisiblePasswordField(ancestor) && !this.hasTooManyInputs(ancestor);
        if (isCheckout && isAddressForm(this.classifyFields(ancestor, []).map(field => field.name))) {
          this.checkoutWrapper = ancestor;
        }
        break;
      }
    }
    return this.checkoutWrapper;
  }

  /**
   * Whether the clicked element is a name, email, address or phone field of an address form, or the email field of a form
   * without a visible password field (such as the email step of a checkout, or a newsletter), where the identity joins the logins.
   */
  protected claimsClickedField(): boolean {
    if (this.hasTooManyInputs(this.getFormWrapper())) {
      return false;
    }

    // Quick check on the clicked field alone first: most focused fields are no identity field, and the full form scan is far more costly.
    const clickedElements = this.getClickedElements();
    if (!clickedElements.some(element => IDENTITY_FIELD_SEARCHES.some(([, entry, types]) => this.matchesEntry(element, entry, types)))) {
      return false;
    }

    const form = this.getForm();
    const passwordScope = this.getFormWrapper() ?? this.document.body;
    const isEmailWithoutPassword = form.emailField !== null && clickedElements.includes(form.emailField) && !this.hasVisiblePasswordField(passwordScope);
    const isIdentityField = getIdentityFields(form).some(field => clickedElements.includes(field)) && (this.containsIdentityForm() || isEmailWithoutPassword);
    devLog('[IdentityFormDetector] getDetectedFieldType:', isIdentityField ? 'identity' : 'null', '-', describeElement(this.clickedElement));
    return isIdentityField;
  }

  /**
   * Whether the element holds a visible password field, which makes its form a login or registration.
   */
  private hasVisiblePasswordField(root: Element): boolean {
    return Array.from(root.querySelectorAll<HTMLElement>('input[type="password"]')).some(field => this.isElementVisible(field));
  }

  /**
   * Create a form entry. The payment card fields of the same form are the card detector's ("name on card" is no name field).
   * A form with several address sections, such as a delivery and a billing address, gets the fields of the clicked section
   * only; the fields outside every section, such as an email field below them, belong to the first section.
   */
  protected detectFormFields(wrapper: HTMLElement | null): IdentityFormFields {
    const cardDetector = new CardFormDetector(this.document, this.clickedElement ?? undefined);
    const cardFields: HTMLInputElement[] = cardDetector.containsCardForm() ? getCardFields(cardDetector.getForm()) : [];
    const split = splitSections(wrapper ?? this.document.body, this.classifyFields(wrapper, cardFields));
    if (!split) {
      const fields = this.claimFields(wrapper, cardFields);
      return { form: wrapper as HTMLFormElement, ...fields, genderField: this.findGenderChoice(wrapper, CombinedPersonFieldPatterns.gender, [...cardFields, ...claimedInputs(fields)]) };
    }

    const clickedElements = this.getClickedElements();
    const section = split.sections.find(children => children.some(child => clickedElements.some(clicked => child.contains(clicked)))) ?? split.sections[0];
    devLog('[IdentityFormDetector] Address section', split.sections.indexOf(section) + 1, 'of', split.sections.length, '-', describeElement(section[0] as HTMLElement));

    const otherChildren = Array.from(split.container.children).filter(child => !section.includes(child));
    const fields = this.claimFields(split.container as HTMLElement, [...cardFields, ...inputsIn(otherChildren)]);
    const isFirstSection = section === split.sections[0];
    if (isFirstSection) {
      const outside = this.claimFields(wrapper, [...cardFields, ...inputsIn(split.sections.flat())]);
      for (const name of INPUT_FIELD_NAMES) {
        fields[name] ??= outside[name];
      }
      if (fields.birthdateField === NO_BIRTHDATE_FIELDS) {
        fields.birthdateField = outside.birthdateField;
      }
    }

    /**
     * Whether the element is in the clicked section; the elements outside every section are in the first one.
     */
    const isInSection = (element: Element): boolean => section.some(child => child.contains(element)) || (isFirstSection && !split.sections.flat().some(child => child.contains(element)));
    const genderField = this.findGenderChoice(wrapper, CombinedPersonFieldPatterns.gender, [...cardFields, ...claimedInputs(fields)], isInSection);
    return { form: wrapper as HTMLFormElement, ...fields, genderField };
  }

  /**
   * The identity fields in `root`, found in the order of {@link IDENTITY_FIELD_SEARCHES} and never reused, skipping `excluded`
   * and the fields whose autocomplete token names another field. A second email field is no address field. The birthdate is
   * one date field, or day, month and year fields together. The clicked field always gets the first field it matches.
   */
  private claimFields(root: HTMLElement | null, excluded: HTMLInputElement[]): ClaimedFields {
    const claimed = [...excluded];
    const namedBy = autocompleteFieldNames(inputsIn([root ?? this.document.body]));

    /**
     * The fields whose autocomplete token names another field than `name`.
     */
    const namedOtherwise = (name: IdentityFieldName): HTMLInputElement[] => Array.from(namedBy.keys()).filter(input => !isClaimableAs(namedBy.get(input) ?? null, name));

    const fields = {} as ClaimedFields;
    for (const [name, entry, types] of IDENTITY_FIELD_SEARCHES) {
      const field = this.findInputField(root, entry, types, [...claimed, ...namedOtherwise(name)]);
      fields[name] = field;
      if (field) {
        claimed.push(field);
      }
      if (name === 'emailField') {
        // The login's confirmation words ("Repeat email"), on a field that looks like an email field too.
        fields.emailConfirmField = this.findEmailConfirmField(root, field, CombinedLoginFieldPatterns.emailConfirm, claimed, entry);
        claimed.push(...this.findAllInputFields(root, entry, types, claimed));
      }
    }

    const birthdate = this.findBirthdateFields(root, CombinedBirthdateFieldPatterns, claimed);
    fields.birthdateField = birthdate.single || (birthdate.day && birthdate.month && birthdate.year) ? birthdate : NO_BIRTHDATE_FIELDS;

    // A first name field marked as a full name ("name") next to a last name field is the first name.
    const fullName = fields.fullNameField;
    if (fullName && fields.lastNameField && !fields.firstNameField && this.matchesEntry(fullName, FIRST_NAME_WORDS, ['text'])) {
      fields.firstNameField = fullName;
      fields.fullNameField = null;
    }

    // An addition field without a house number field that names the house number too ("House number and addition") is the house number.
    const addition = fields.houseNumberAdditionField;
    if (addition && !fields.houseNumberField && this.matchesEntry(addition, CombinedIdentityFieldPatterns.houseNumber, NUMERIC_INPUT_TYPES)) {
      fields.houseNumberField = addition;
      fields.houseNumberAdditionField = null;
    }

    // Without a form around them, a field elsewhere on the page (an account phone) can win; a match among the other fields replaces it.
    for (const [name, entry, types] of IDENTITY_FIELD_SEARCHES) {
      const winner = fields[name];
      const others = winner ? commonAncestor(claimedInputs(fields).filter(field => field !== winner)) : null;
      if (winner && others && !others.contains(winner)) {
        const taken = [...excluded, ...claimedInputs(fields), birthdate.single, birthdate.day, birthdate.month, birthdate.year].filter((field): field is HTMLInputElement => field !== null);
        fields[name] = this.findInputField(others as HTMLElement, entry, types, [...taken, ...namedOtherwise(name)]) ?? winner;
      }
    }
    return fields;
  }

  /**
   * Every identity field in the form with the field its autocomplete token names, else the first field of
   * {@link IDENTITY_FIELD_SEARCHES} it matches, skipping `excluded`.
   */
  private classifyFields(wrapper: HTMLElement | null, excluded: HTMLInputElement[]): ClassifiedField[] {
    const classified: ClassifiedField[] = [];
    const taken = [...excluded];
    const namedBy = autocompleteFieldNames(inputsIn([wrapper ?? this.document.body]));
    for (const [name, entry, types] of IDENTITY_FIELD_SEARCHES) {
      const fields = this.filterOutNestedDuplicates(this.findAllInputFields(wrapper, entry, types, taken), taken).filter(field => isClaimableAs(namedBy.get(field) ?? autocompleteFieldName(field), name));
      taken.push(...fields);
      classified.push(...fields.map(element => ({ element, name })));
    }
    return classified;
  }
}
