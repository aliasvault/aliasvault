import type { Gender } from '@aliasvault/models/identity';

/**
 * The identity values handed to a page for one fill.
 */
export type IdentityFillData = {
  gender?: Gender;
  birthDate?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  company?: string;
  email?: string;
  phone?: string;
  addressLine1?: string;
  addressLine2?: string;
  postalCode?: string;
  city?: string;
  state?: string;
  countryCode?: string;
  countryNames?: string[];
};

/**
 * The background's answer to an identity fill; `confirmedByUser` is set when the user approved it in the safety check window.
 */
export type IdentityFillResponse = { success: boolean; identity?: IdentityFillData; confirmedByUser?: boolean; cancelled?: boolean; error?: string };
