import { normalizeTotpParameters, TOTP_ALGORITHM_STEAM, TOTP_DEFAULT_ALGORITHM } from '@aliasvault/models/vault';

import type { TotpCodeEntity } from './VaultEntities';

/**
 * Format a TOTP code as an otpauth:// URI that the importer's `sanitizeTotpSecretKey` reads back with the same
 * name and parameters.
 *
 * @param totpCode - The TOTP code
 * @param blankLabel - The label to write when the code has no name
 * @returns The otpauth:// URI
 */
export function formatTotpUri(totpCode: Pick<TotpCodeEntity, 'Name' | 'SecretKey' | 'Algorithm' | 'Digits' | 'Period'>, blankLabel: string = ''): string {
  const name = (totpCode.Name ?? '').trim();
  const colonIndex = name.indexOf(':');
  const issuer = colonIndex > 0 ? name.substring(0, colonIndex).trim() : '';
  const label = issuer.length > 0 ? name.substring(colonIndex + 1).trim() : (name.length > 0 ? name : blankLabel);
  const params = new URLSearchParams({ secret: totpCode.SecretKey });
  if (issuer.length > 0) {
    params.set('issuer', issuer);
  }
  const parameters = normalizeTotpParameters(totpCode.Algorithm, totpCode.Digits, totpCode.Period);
  const isSteam = parameters.Algorithm === TOTP_ALGORITHM_STEAM;
  params.set('algorithm', isSteam ? TOTP_DEFAULT_ALGORITHM : parameters.Algorithm);
  params.set('digits', String(parameters.Digits));
  params.set('period', String(parameters.Period));
  if (isSteam) {
    params.set('encoder', 'steam');
  }
  return `otpauth://totp/${encodeURIComponent(label)}?${params.toString()}`;
}
