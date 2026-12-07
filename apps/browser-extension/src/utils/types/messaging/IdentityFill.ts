/**
 * The identity values handed to a page for one fill.
 */
export type IdentityFillData = {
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

export type IdentityFillResponse = { success: boolean; identity?: IdentityFillData; cancelled?: boolean; error?: string };
