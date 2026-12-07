import { Gender } from '@aliasvault/models/identity';

import { devLog } from '@/utils/devLogger/DevLogger';
import { CardFormDetector, getCardFields } from '@/utils/formDetector/card/CardFormDetector';
import { describeElement, getDescribingHosts, readFieldAttribute } from '@/utils/formDetector/FieldDescription';
import { CombinedFieldExclusionPatterns, type FieldPatternEntry } from '@/utils/formDetector/FieldPatterns';
import { FormDetector } from '@/utils/formDetector/FormDetector';
import { DetectedFieldType } from '@/utils/formDetector/FormFields';

import { CombinedGenderOptionPatterns, CombinedIdentityFieldExclusionPatterns, CombinedIdentityFieldPatterns } from './IdentityFieldPatterns';
import { type GenderChoice, type IdentityFormFields } from './IdentityFormFields';

/** The name of an input field in {@link IdentityFormFields}. */
type IdentityFieldName = Exclude<keyof IdentityFormFields, 'form' | 'genderField'>;

/** Input types a house number or postal code input can have. */
const NUMERIC_INPUT_TYPES = ['text', 'tel', 'number'];

/**
 * Each identity field with its entry and the input types it is searched in, in the order the fields are claimed. A field with
 * more specific words comes before the field whose words it also holds: "street number" before "street", "company name" and
 * every other field before the first name, which matches a bare "name".
 */
const IDENTITY_FIELD_SEARCHES: [IdentityFieldName, FieldPatternEntry, string[]][] = [
  ['emailField', CombinedIdentityFieldPatterns.email, ['text', 'email']],
  ['middleNameField', CombinedIdentityFieldPatterns.middleName, ['text']],
  ['lastNameField', CombinedIdentityFieldPatterns.lastName, ['text']],
  ['fullNameField', CombinedIdentityFieldPatterns.fullName, ['text']],
  ['companyField', CombinedIdentityFieldPatterns.company, ['text']],
  ['houseNumberAdditionField', CombinedIdentityFieldPatterns.houseNumberAddition, ['text']],
  ['houseNumberField', CombinedIdentityFieldPatterns.houseNumber, NUMERIC_INPUT_TYPES],
  ['addressLine2Field', CombinedIdentityFieldPatterns.addressLine2, ['text']],
  ['addressLine1Field', CombinedIdentityFieldPatterns.addressLine1, ['text']],
  ['postalCodeField', CombinedIdentityFieldPatterns.postalCode, NUMERIC_INPUT_TYPES],
  ['cityField', CombinedIdentityFieldPatterns.city, ['text']],
  ['countryField', CombinedIdentityFieldPatterns.country, ['text', 'select']],
  ['stateField', CombinedIdentityFieldPatterns.state, ['text', 'select']],
  ['phoneField', CombinedIdentityFieldPatterns.phone, NUMERIC_INPUT_TYPES],
  ['firstNameField', CombinedIdentityFieldPatterns.firstName, ['text']],
];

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

/**
 * An option text as the gender words are compared: lower case, single spaces and no full stop at the end ("Dhr." is "dhr").
 */
function normalizeOptionText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\.$/, '');
}

/** The words of each gender option, normalized. */
const GENDER_OPTION_WORDS: [Gender, Set<string>][] = [
  [Gender.Male, new Set(CombinedGenderOptionPatterns.male.map(normalizeOptionText))],
  [Gender.Female, new Set(CombinedGenderOptionPatterns.female.map(normalizeOptionText))],
  [Gender.Other, new Set(CombinedGenderOptionPatterns.other.map(normalizeOptionText))],
];

/**
 * The option that stands for each gender, by one of its texts, or null when there is no male and female option: then the
 * options are no gender or title choice.
 */
function genderOptions(options: [HTMLElement, (string | null | undefined)[]][]): GenderChoice['options'] | null {
  const byGender: GenderChoice['options'] = {};
  for (const [element, texts] of options) {
    const normalized = texts.filter((text): text is string => !!text).map(normalizeOptionText);
    const gender = GENDER_OPTION_WORDS.find(([, words]) => normalized.some(text => words.has(text)))?.[0];
    if (gender && !byGender[gender]) {
      byGender[gender] = element;
    }
  }
  return byGender[Gender.Male] && byGender[Gender.Female] ? byGender : null;
}

/**
 * The inputs and selects among and inside the elements.
 */
function inputsIn(elements: Element[]): HTMLInputElement[] {
  return elements.flatMap(element => [element, ...Array.from(element.querySelectorAll('input, select'))]).filter(element => element.matches('input, select')) as HTMLInputElement[];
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

/**
 * The identity field named by the autocomplete token of the element, such as `cityField` for "billing address-level2", or null.
 */
function autocompleteFieldName(element: HTMLElement): IdentityFieldName | null {
  const tokens = readFieldAttribute(element, getDescribingHosts(element), 'data-av-autocomplete', 'autocomplete').split(/\s+/);
  return IDENTITY_FIELD_SEARCHES.find(([, entry]) => entry.autocomplete?.some(token => tokens.includes(token)))?.[0] ?? null;
}

/**
 * The identity fields found in a form.
 */
export function getIdentityFields(form: IdentityFormFields | null): HTMLInputElement[] {
  if (!form) {
    return [];
  }
  return IDENTITY_FIELD_SEARCHES.map(([name]) => form[name]).filter((field): field is HTMLInputElement => field !== null);
}

/**
 * Detects name and address forms, such as the shipping address of a checkout.
 */
export class IdentityFormDetector extends FormDetector<IdentityFormFields> {
  protected readonly fieldType = DetectedFieldType.Identity;

  protected readonly explicitAutocompleteTokens = IDENTITY_FIELD_SEARCHES.flatMap(([, entry]) => entry.autocomplete ?? []);

  protected override readonly exclusionPatterns = [...CombinedFieldExclusionPatterns, ...CombinedIdentityFieldExclusionPatterns];

  /** The email and name fields, which an alias fills too. */
  protected override readonly sharedFields: IdentityFieldName[] = ['emailField', 'fullNameField', 'firstNameField', 'middleNameField', 'lastNameField'];

  /**
   * Whether the form asks for an address: its street, postal code or city field is named by an autocomplete token, it has a
   * postal code field next to a street or city field, or it is an address form by {@link isAddressForm}. A form with only name
   * fields is a registration form, which an alias fills.
   */
  public containsIdentityForm(): boolean {
    const form = this.getForm();
    const { addressLine1Field, postalCodeField, cityField } = form;
    if ([addressLine1Field, postalCodeField, cityField].some(field => field !== null && this.hasExplicitAutocomplete(field))) {
      return true;
    }
    return (postalCodeField !== null && (addressLine1Field !== null || cityField !== null)) || isAddressForm(IDENTITY_FIELD_SEARCHES.map(([name]) => name).filter(name => form[name] !== null));
  }

  /**
   * The identity fields of the form around the clicked element, or of the whole document without one.
   */
  public getForm(): IdentityFormFields {
    return this.detectForm();
  }

  /**
   * Whether the clicked field is one of {@link IDENTITY_TRIGGER_FIELDS}.
   */
  public isTriggerField(): boolean {
    const clickedField = this.getClickedField();
    return IDENTITY_TRIGGER_FIELDS.some(name => name === clickedField);
  }

  /**
   * Whether the clicked element is a name, email, address or phone field of an address form.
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
    const isIdentityField = getIdentityFields(form).some(field => clickedElements.includes(field)) && this.containsIdentityForm();
    devLog('[IdentityFormDetector] getDetectedFieldType:', isIdentityField ? 'identity' : 'null', '-', describeElement(this.clickedElement));
    return isIdentityField;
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
      return { form: wrapper as HTMLFormElement, ...this.claimFields(wrapper, cardFields), genderField: this.findGenderChoice(wrapper, () => true) };
    }

    const clickedElements = this.getClickedElements();
    const section = split.sections.find(children => children.some(child => clickedElements.some(clicked => child.contains(clicked)))) ?? split.sections[0];
    devLog('[IdentityFormDetector] Address section', split.sections.indexOf(section) + 1, 'of', split.sections.length, '-', describeElement(section[0] as HTMLElement));

    const otherChildren = Array.from(split.container.children).filter(child => !section.includes(child));
    const fields = this.claimFields(split.container as HTMLElement, [...cardFields, ...inputsIn(otherChildren)]);
    const isFirstSection = section === split.sections[0];
    if (isFirstSection) {
      const outside = this.claimFields(wrapper, [...cardFields, ...inputsIn(split.sections.flat())]);
      for (const [name] of IDENTITY_FIELD_SEARCHES) {
        fields[name] ??= outside[name];
      }
    }

    /**
     * Whether the element is in the clicked section; the elements outside every section are in the first one.
     */
    const isInSection = (element: Element): boolean => section.some(child => child.contains(element)) || (isFirstSection && !split.sections.flat().some(child => child.contains(element)));
    return { form: wrapper as HTMLFormElement, ...fields, genderField: this.findGenderChoice(wrapper, isInSection) };
  }

  /**
   * The gender or title choice among the elements `isAllowed` accepts: a select, a group of radio buttons or a custom dropdown
   * (a button with a listbox) whose options hold a male and a female option, such as "Dhr." and "Mevr.".
   */
  private findGenderChoice(root: HTMLElement | null, isAllowed: (element: Element) => boolean): GenderChoice | null {
    const scope = root ?? this.document.body;

    /**
     * Whether the element is in the section and visible.
     */
    const isCandidate = (element: HTMLElement): boolean => isAllowed(element) && this.isElementVisible(element, false);

    for (const select of Array.from(scope.querySelectorAll('select')).filter(isCandidate)) {
      const options = genderOptions(Array.from(select.options).map(option => [option, [option.text, option.value]]));
      if (options) {
        return { kind: 'select', control: select, options };
      }
    }

    const radioGroups = new Map<string, HTMLInputElement[]>();
    for (const radio of Array.from(scope.querySelectorAll<HTMLInputElement>('input[type="radio"]'))) {
      // Styled radio buttons are often hidden behind their label.
      if (isAllowed(radio) && [radio, ...Array.from(radio.labels ?? [])].some(element => this.isElementVisible(element, false))) {
        radioGroups.set(radio.name, [...(radioGroups.get(radio.name) ?? []), radio]);
      }
    }
    for (const radios of radioGroups.values()) {
      const options = genderOptions(radios.map(radio => [radio, [radio.value, ...Array.from(radio.labels ?? []).map(label => label.textContent)]]));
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
    return null;
  }

  /**
   * The identity fields in `root`, found in the order of {@link IDENTITY_FIELD_SEARCHES} and never reused, skipping `excluded`.
   * A second email field is no address field.
   */
  private claimFields(root: HTMLElement | null, excluded: HTMLInputElement[]): Record<IdentityFieldName, HTMLInputElement | null> {
    const claimed = [...excluded];
    const fields = {} as Record<IdentityFieldName, HTMLInputElement | null>;
    for (const [name, entry, types] of IDENTITY_FIELD_SEARCHES) {
      fields[name] = this.claimField(root, entry, types, claimed);
      if (name === 'emailField') {
        claimed.push(...this.findAllInputFields(root, entry, types, claimed));
      }
    }

    // An addition field without a house number field that names the house number too ("Huisnummer en toevoeging") is the house number.
    const addition = fields.houseNumberAdditionField;
    if (addition && !fields.houseNumberField && this.matchesEntry(addition, CombinedIdentityFieldPatterns.houseNumber, NUMERIC_INPUT_TYPES)) {
      fields.houseNumberField = addition;
      fields.houseNumberAdditionField = null;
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
    for (const [name, entry, types] of IDENTITY_FIELD_SEARCHES) {
      const fields = this.filterOutNestedDuplicates(this.findAllInputFields(wrapper, entry, types, taken), taken)
        .filter(field => [name, null].includes(autocompleteFieldName(field)));
      taken.push(...fields);
      classified.push(...fields.map(element => ({ element, name })));
    }
    return classified;
  }
}
