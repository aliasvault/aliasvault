import { normalizeTotpAlgorithm, normalizeTotpDigits, normalizeTotpParameters, normalizeTotpPeriod, TOTP_ALGORITHM_STEAM, TOTP_DEFAULT_ALGORITHM, TOTP_DEFAULT_DIGITS, TOTP_DEFAULT_PERIOD } from '@aliasvault/models/vault';

import type { TotpParameters } from './TotpUtility';

/**
 * Parsed `otpauth://totp/` or Steam Guard URI components.
 */
export type OtpAuthUri = {
  /** URL-decoded path component, typically "Issuer:account". */
  label: string;
  /** The label without its "Issuer:" prefix (kept when it differs from the `issuer` parameter). */
  account: string;
  /** Base32 secret from the `secret` query parameter. */
  secret: string;
  /** Optional `issuer` query parameter. */
  issuer?: string;
  /** Algorithm from the `algorithm` parameter, or STEAM for a Steam Guard code, normalized. */
  algorithm: string;
  /** Code length from the `digits` parameter, normalized. */
  digits: number;
  /** Time step from the `period` parameter, normalized. */
  period: number;
};

/** The scheme of every otpauth URI, which QR code scanners and link handlers filter on. */
export const OTPAUTH_URI_PREFIX = 'otpauth://';

/** The prefix of a bare Steam Guard secret, as in `steam://JBSWY3DPEHPK3PXP`. */
export const STEAM_URI_PREFIX = 'steam://';

/** The prefix of a TOTP URI, as in `otpauth://totp/Issuer:account?secret=JBSWY3DPEHPK3PXP`. */
const TOTP_URI_PREFIX = `${OTPAUTH_URI_PREFIX}totp/`;

/**
 * Whether the input is a TOTP or Steam Guard URI rather than a bare secret (scheme compared case-insensitively).
 * @param input - The secret or URI
 */
export function isOtpAuthUri(input: string): boolean {
  const lower = input.trim().toLowerCase();
  return lower.startsWith(TOTP_URI_PREFIX) || lower.startsWith(STEAM_URI_PREFIX);
}

/**
 * Parse an `otpauth://totp/` URI. HOTP URIs are rejected as these are not supported.
 * @param uri - The URI
 * @returns The parsed components, or null when the input is not a TOTP URI carrying a secret
 */
export function parseOtpAuthUri(uri: string): OtpAuthUri | null {
  const trimmed = steamUriAsTotpUri(uri.trim());
  if (!trimmed.toLowerCase().startsWith(TOTP_URI_PREFIX)) {
    return null;
  }

  const rest = trimmed.slice(TOTP_URI_PREFIX.length);
  const queryIdx = rest.indexOf('?');
  const labelEncoded = queryIdx >= 0 ? rest.slice(0, queryIdx) : rest;
  const queryString = queryIdx >= 0 ? rest.slice(queryIdx + 1) : '';

  let label: string;
  try {
    label = decodeURIComponent(labelEncoded);
  } catch {
    label = labelEncoded;
  }

  const params = new URLSearchParams(queryString);
  const secret = params.get('secret');
  if (!secret) {
    return null;
  }

  const issuer = params.get('issuer');
  const issuerSeparator = label.indexOf(':');
  // The label prefix is the issuer only when no issuer parameter contradicts it; otherwise the colon belongs to the account.
  const labelPrefix = issuerSeparator >= 0 ? label.slice(0, issuerSeparator).trim() : null;

  const prefixIsIssuer = labelPrefix !== null && (!issuer?.trim() || labelPrefix.toLowerCase() === issuer.trim().toLowerCase());
  const algorithm = isSteam(params) ? TOTP_ALGORITHM_STEAM : params.get('algorithm');
  const parameters = normalizeTotpParameters(algorithm, params.get('digits'), params.get('period'));
  return {
    label,
    account: prefixIsIssuer ? label.slice(issuerSeparator + 1).trim() : label,
    secret,
    ...(issuer ? { issuer } : {}),
    algorithm: parameters.Algorithm,
    digits: parameters.Digits,
    period: parameters.Period,
  };
}

/**
 * A `steam://<secret>` rewritten as the equivalent `encoder=steam` TOTP URI, so one parser reads both; other input is returned as-is.
 * @param uri - The trimmed input
 * @returns The TOTP URI, or the input
 */
function steamUriAsTotpUri(uri: string): string {
  if (!uri.toLowerCase().startsWith(STEAM_URI_PREFIX)) {
    return uri;
  }
  return `${TOTP_URI_PREFIX}?secret=${encodeURIComponent(uri.slice(STEAM_URI_PREFIX.length))}&encoder=steam`;
}

/**
 * Whether a TOTP URI holds a Steam Guard code: `encoder=steam`, or `issuer=Steam` without other digits. The latter is the URI
 * Steam itself issues, which has no marker; Steam issues no other TOTP codes.
 * @param params - The query parameters
 */
function isSteam(params: URLSearchParams): boolean {
  if (params.get('encoder')?.toLowerCase() === 'steam') {
    return true;
  }
  const digits = params.get('digits');
  return params.get('issuer')?.trim().toLowerCase() === 'steam' && (digits === null || digits.trim() === '5');
}

/**
 * The name for a code imported from an otpauth URI: "Issuer: account" when the URI names an issuer, else the account.
 * @param parsed - The parsed URI
 */
export function otpAuthDisplayName(parsed: OtpAuthUri): string {
  const issuer = parsed.issuer?.trim() ?? '';
  if (issuer.length === 0) {
    return parsed.account;
  }
  return parsed.account.length > 0 ? `${issuer}: ${parsed.account}` : issuer;
}

/**
 * Serialize a TOTP code back to an `otpauth://` URI. Non-default parameters are written out so a
 * scanned QR reproduces the same codes.
 *
 * @param label - URL-encoded label, typically "Issuer:account"
 * @param secretKey - Base32 secret
 * @param issuer - Issuer name
 * @param parameters - Stored algorithm/digits/period
 * @returns The otpauth:// URI
 */
export function buildOtpAuthUri(label: string, secretKey: string, issuer: string, parameters?: TotpParameters): string {
  const { Algorithm: algorithm, Digits: digits, Period: period } = normalizeTotpParameters(parameters?.Algorithm, parameters?.Digits, parameters?.Period);

  let uri = `${TOTP_URI_PREFIX}${label}?secret=${secretKey}&issuer=${encodeURIComponent(issuer)}`;
  if (algorithm === TOTP_ALGORITHM_STEAM) {
    return `${uri}&digits=${digits}&encoder=steam`;
  }
  if (algorithm !== TOTP_DEFAULT_ALGORITHM) {
    uri += `&algorithm=${algorithm}`;
  }
  if (digits !== TOTP_DEFAULT_DIGITS) {
    uri += `&digits=${digits}`;
  }
  if (period !== TOTP_DEFAULT_PERIOD) {
    uri += `&period=${period}`;
  }
  return uri;
}

/**
 * A TOTP code as entered in an editor or import: the Base32 secret, the name and its RFC 6238 parameters.
 */
export type TotpEntry = {
  secretKey: string;
  name: string;
  algorithm: string;
  digits: number;
  period: number;
};

/**
 * The advanced fields of a TOTP editor. Period is the raw text of its number input.
 */
export type TotpAdvancedValues = {
  algorithm: string;
  digits: number;
  period: string;
};

/**
 * The advanced field values for stored parameters, or the RFC 6238 defaults.
 * @param parameters - Stored algorithm/digits/period
 */
export function totpAdvancedValues(parameters?: TotpParameters): TotpAdvancedValues {
  return {
    algorithm: normalizeTotpAlgorithm(parameters?.Algorithm),
    digits: normalizeTotpDigits(parameters?.Digits),
    period: String(normalizeTotpPeriod(parameters?.Period)),
  };
}

/**
 * The normalized parameters for the advanced field values, falling back to the defaults for anything unusable.
 * @param advanced - The advanced field values
 */
export function totpParametersFrom(advanced: TotpAdvancedValues): Required<TotpParameters> {
  return normalizeTotpParameters(advanced.algorithm, advanced.digits, advanced.period);
}

/**
 * Resolve a bare Base32 secret or an `otpauth://totp/` URI to a TOTP entry. A URI supplies its own parameters and, when
 * `nameInput` is blank, the name; `advanced` (picked by hand) overrides both the URI and the defaults.
 * @param secretInput - The bare secret or otpauth URI
 * @param nameInput - The name entered by the user, may be blank
 * @param advanced - Parameters picked by hand
 * @returns The entry, or null when the input holds no valid Base32 secret
 */
export function resolveTotpEntry(secretInput: string, nameInput: string, advanced?: TotpAdvancedValues): TotpEntry | null {
  let secretKey = secretInput.trim();
  let name = nameInput.trim();
  let algorithm = TOTP_DEFAULT_ALGORITHM;
  let digits = TOTP_DEFAULT_DIGITS;
  let period = TOTP_DEFAULT_PERIOD;

  if (isOtpAuthUri(secretKey)) {
    const parsed = parseOtpAuthUri(secretKey);
    if (!parsed) {
      return null;
    }
    secretKey = parsed.secret;
    ({ algorithm, digits, period } = parsed);
    if (name.length === 0) {
      name = otpAuthDisplayName(parsed);
    }
  }

  secretKey = secretKey.replace(/\s/g, '');
  if (!/^[A-Z2-7]+=*$/i.test(secretKey)) {
    return null;
  }

  if (advanced) {
    const parameters = totpParametersFrom(advanced);
    return { secretKey, name, algorithm: parameters.Algorithm, digits: parameters.Digits, period: parameters.Period };
  }
  return { secretKey, name, algorithm, digits, period };
}

/**
 * Whether any of the parameters differs from the RFC 6238 defaults, so an editor can open its advanced section.
 * @param parameters - Stored algorithm/digits/period
 */
export function hasCustomTotpParameters(parameters?: TotpParameters): boolean {
  const normalized = normalizeTotpParameters(parameters?.Algorithm, parameters?.Digits, parameters?.Period);
  return normalized.Algorithm !== TOTP_DEFAULT_ALGORITHM || normalized.Digits !== TOTP_DEFAULT_DIGITS || normalized.Period !== TOTP_DEFAULT_PERIOD;
}

/**
 * The name an algorithm picker shows: "Steam" for a Steam Guard code, else the algorithm as stored.
 * @param algorithm - A supported algorithm
 */
export function totpAlgorithmLabel(algorithm: string): string {
  return algorithm === TOTP_ALGORITHM_STEAM ? 'Steam' : algorithm;
}
