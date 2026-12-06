import type { FormFields } from '@/utils/formDetector/FormFields';

/**
 * The fields of a 2FA form.
 */
export type TotpFormFields = FormFields & {
    /** The one-time code input; for a split code, its first box. */
    totpField: HTMLInputElement | null;
};
