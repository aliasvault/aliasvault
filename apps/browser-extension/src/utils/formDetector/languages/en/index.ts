import { card } from './card';
import { common } from './common';
import { login } from './login';
import { totp } from './totp';

import type { FormLanguage } from '../FormLanguage';

/**
 * English form words.
 */
export const en: FormLanguage = { common, login, card, totp };
