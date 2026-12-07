import { card } from './card';
import { common } from './common';
import { identity } from './identity';
import { login } from './login';
import { totp } from './totp';

import type { FormLanguage } from '../FormLanguage';

/**
 * English form words.
 */
export const en: FormLanguage = { common, login, identity, card, totp };
