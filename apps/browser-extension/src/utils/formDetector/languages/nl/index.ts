import { card } from './card';
import { common } from './common';
import { login } from './login';
import { totp } from './totp';

import type { FormLanguage } from '../FormLanguage';

/**
 * Dutch form words.
 */
export const nl: FormLanguage = { common, login, card, totp };
