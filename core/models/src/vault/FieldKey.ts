/**
 * System field keys for the field-based data model.
 * These keys map to FieldDefinition.FieldKey values.
 *
 * System fields use predefined string keys for consistent reference
 * across all platforms. Custom (user-defined) fields have FieldKey = NULL
 * and are identified by their GUID and user-provided Label.
 *
 * Usage:
 * ```typescript
 * // Query by field key
 * WHERE FieldKey = FieldKey.LoginUsername
 *
 * // Insert system field
 * FieldKey = FieldKey.LoginPassword
 *
 * // Custom field
 * FieldKey = null  // User-defined field
 * ```
 */
export const FieldKey = {
  /**
   * Login username field
   * Type: Text
   */
  LoginUsername: 'login.username',

  /**
   * Login password field
   * Type: Password
   */
  LoginPassword: 'login.password',

  /**
   * Login email field
   * Type: Email
   */
  LoginEmail: 'login.email',

  /**
   * Login URL field (multi-value)
   * Type: URL
   */
  LoginUrl: 'login.url',

  /**
   * Credit card number field
   * Type: Text
   */
  CardNumber: 'card.number',

  /**
   * Credit card cardholder name field
   * Type: Text
   */
  CardCardholderName: 'card.cardholder_name',

  /**
   * Credit card expiry month field
   * Type: Text
   */
  CardExpiryMonth: 'card.expiry_month',

  /**
   * Credit card expiry year field
   * Type: Text
   */
  CardExpiryYear: 'card.expiry_year',

  /**
   * Credit card CVV field
   * Type: Password
   */
  CardCvv: 'card.cvv',

  /**
   * Credit card PIN field
   * Type: Password
   */
  CardPin: 'card.pin',

  /**
   * Alias first name field
   * Type: Text
   */
  AliasFirstName: 'alias.first_name',

  /**
   * Alias last name field
   * Type: Text
   */
  AliasLastName: 'alias.last_name',

  /**
   * Alias gender field
   * Type: Text
   */
  AliasGender: 'alias.gender',

  /**
   * Alias birth date field
   * Type: Date
   */
  AliasBirthdate: 'alias.birthdate',

  /**
   * Notes content field
   * Type: TextArea
   */
  NotesContent: 'notes.content',

  /**
   * Identity first name field
   * Type: Text
   */
  IdentityFirstName: 'identity.first_name',

  /**
   * Identity middle name field (middle names or an initial)
   * Type: Text
   */
  IdentityMiddleName: 'identity.middle_name',

  /**
   * Identity last name field
   * Type: Text
   */
  IdentityLastName: 'identity.last_name',

  /**
   * Identity birth date field (yyyy-MM-dd)
   * Type: Date
   */
  IdentityBirthdate: 'identity.birthdate',

  /**
   * Identity gender field
   * Type: Text
   */
  IdentityGender: 'identity.gender',

  /**
   * Identity company or organization field
   * Type: Text
   */
  IdentityCompany: 'identity.company',

  /**
   * Identity email field (a plain value, never an email alias)
   * Type: Email
   */
  IdentityEmail: 'identity.email',

  /**
   * Identity phone number field
   * Type: Phone
   */
  IdentityPhone: 'identity.phone',

  /**
   * Identity address line 1 field (street and house number)
   * Type: Text
   */
  IdentityAddressLine1: 'identity.address_line1',

  /**
   * Identity address line 2 field
   * Type: Text
   */
  IdentityAddressLine2: 'identity.address_line2',

  /**
   * Identity postal code field
   * Type: Text
   */
  IdentityPostalCode: 'identity.postal_code',

  /**
   * Identity city field
   * Type: Text
   */
  IdentityCity: 'identity.city',

  /**
   * Identity state, province or region field
   * Type: Text
   */
  IdentityState: 'identity.state',

  /**
   * Identity country field (ISO 3166-1 alpha-2 code, such as NL)
   * Type: Text
   */
  IdentityCountry: 'identity.country',

  /**
   * Wi-Fi network name (SSID) field
   * Type: Text
   */
  WifiSsid: 'wifi.ssid',

  /**
   * Wi-Fi network password field
   * Type: Hidden
   */
  WifiPassword: 'wifi.password',

  /**
   * Wi-Fi hidden network field ("true" when the network does not broadcast its name)
   * Type: Checkbox
   */
  WifiHidden: 'wifi.hidden',
} as const;

/**
 * Type representing all valid field key values
 */
export type FieldKeyValue = typeof FieldKey[keyof typeof FieldKey];
