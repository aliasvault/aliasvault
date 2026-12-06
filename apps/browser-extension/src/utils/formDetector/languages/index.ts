import { de } from './de';
import { en } from './en';
import { nl } from './nl';

import type { FormLanguage } from './FormLanguage';

/*
 * The languages whose form words the detectors understand and use, based on this order.
 */
export const FORM_LANGUAGES: FormLanguage[] = [en, nl, de];
