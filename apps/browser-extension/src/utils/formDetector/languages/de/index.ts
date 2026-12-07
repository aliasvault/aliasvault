import { card } from './card';
import { common } from './common';
import { identity } from './identity';
import { login } from './login';
import { totp } from './totp';

import type { FormLanguage } from '../FormLanguage';

/**
 * German form words.
 */
export const de: FormLanguage = { common, login, identity, card, totp };
