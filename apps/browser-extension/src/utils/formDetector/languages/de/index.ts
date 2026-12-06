import { card } from './card';
import { common } from './common';
import { login } from './login';
import { totp } from './totp';

import type { FormLanguage } from '../FormLanguage';

/**
 * German form words.
 */
export const de: FormLanguage = { common, login, card, totp };
