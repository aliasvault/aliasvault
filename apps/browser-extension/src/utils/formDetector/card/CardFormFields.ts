import type { FormFields } from '@/utils/formDetector/FormFields';

/**
 * The fields of a payment card form.
 */
export type CardFormFields = FormFields & {
    cardholderField: HTMLInputElement | null;
    numberField: HTMLInputElement | null;

    // Expiry can be either a single field (MM/YY) or separate month and year fields
    expiryField: {
      single: HTMLInputElement | null;
      month: HTMLInputElement | null;
      year: HTMLInputElement | null;
    };

    cvvField: HTMLInputElement | null;
  };
