import { FieldKey, FieldTypes, type FieldType } from '@aliasvault/models/vault';

/**
 * An identity in the intermediary import format. The document numbers have no identity field and become custom fields.
 */
export type ImportedIdentity = {
  FirstName?: string | null;
  MiddleName?: string | null;
  LastName?: string | null;
  BirthDate?: Date | null;
  Gender?: string | null;
  Company?: string | null;
  Email?: string | null;
  Phone?: string | null;
  /** Street and house number. */
  AddressLine1?: string | null;
  AddressLine2?: string | null;
  PostalCode?: string | null;
  City?: string | null;
  /** State, province or region. */
  State?: string | null;
  Country?: string | null;
  /** SSN and similar national identification numbers. */
  NationalId?: string | null;
  PassportNumber?: string | null;
  LicenseNumber?: string | null;
};

/** The text properties of an identity, which is all of them except the birth date. */
export type ImportedIdentityText = Exclude<keyof ImportedIdentity, 'BirthDate'>;

/** The text properties of an identity that have no identity field. */
type IdentityCustomProperty = 'NationalId' | 'PassportNumber' | 'LicenseNumber';

/** The field key each text property with an identity field is stored under. */
export const IDENTITY_TEXT_FIELD_KEYS: Readonly<Record<Exclude<ImportedIdentityText, IdentityCustomProperty>, string>> = {
  FirstName: FieldKey.IdentityFirstName,
  MiddleName: FieldKey.IdentityMiddleName,
  LastName: FieldKey.IdentityLastName,
  Gender: FieldKey.IdentityGender,
  Company: FieldKey.IdentityCompany,
  Email: FieldKey.IdentityEmail,
  Phone: FieldKey.IdentityPhone,
  AddressLine1: FieldKey.IdentityAddressLine1,
  AddressLine2: FieldKey.IdentityAddressLine2,
  PostalCode: FieldKey.IdentityPostalCode,
  City: FieldKey.IdentityCity,
  State: FieldKey.IdentityState,
  Country: FieldKey.IdentityCountry,
};

/** The label and type of the custom field each property without an identity field is stored as, in display order. */
export const IDENTITY_CUSTOM_FIELDS: Readonly<Record<IdentityCustomProperty, { label: string; fieldType: FieldType }>> = {
  NationalId: { label: 'National ID Number', fieldType: FieldTypes.Hidden },
  PassportNumber: { label: 'Passport Number', fieldType: FieldTypes.Text },
  LicenseNumber: { label: "Driver's License Number", fieldType: FieldTypes.Text },
};
