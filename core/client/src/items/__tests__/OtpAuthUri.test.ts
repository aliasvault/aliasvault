import { describe, expect, it } from 'vitest';

import { buildOtpAuthUri, hasCustomTotpParameters, parseOtpAuthUri, resolveTotpEntry, totpParametersFrom } from '../OtpAuthUri';

const SECRET = 'JBSWY3DPEHPK3PXP';
const STEAM = { algorithm: 'STEAM', digits: 5, period: 30 };
const DEFAULTS = { algorithm: 'SHA1', digits: 6, period: 30 };

describe('Steam Guard codes', () => {
  it('reads the Steam forms of Bitwarden, KeePassXC and Steam itself', () => {
    expect(parseOtpAuthUri(`steam://${SECRET}`)).toMatchObject({ label: '', account: '', secret: SECRET, ...STEAM });
    expect(parseOtpAuthUri(`otpauth://totp/Steam:jane?secret=${SECRET}&period=30&digits=5&issuer=Steam&encoder=steam`)).toMatchObject({ account: 'jane', ...STEAM });
    expect(parseOtpAuthUri(`otpauth://totp/Steam:jane?secret=${SECRET}&issuer=Steam`)).toMatchObject({ account: 'jane', ...STEAM });
  });

  it('keeps a code with Steam in the label only, or with explicit digits, a regular TOTP code', () => {
    expect(parseOtpAuthUri(`otpauth://totp/Steam:jane?secret=${SECRET}`)).toMatchObject(DEFAULTS);
    expect(parseOtpAuthUri(`otpauth://totp/Steam:jane?secret=${SECRET}&issuer=Steam&digits=6`)).toMatchObject(DEFAULTS);
  });

  it('writes a Steam code as a KeePassXC URI that reads back as Steam', () => {
    const uri = buildOtpAuthUri('Steam:jane', SECRET, 'Steam', { Algorithm: 'STEAM', Digits: 6, Period: 60 });

    expect(uri).toBe(`otpauth://totp/Steam:jane?secret=${SECRET}&issuer=Steam&digits=5&encoder=steam`);
    expect(parseOtpAuthUri(uri)).toMatchObject(STEAM);
  });

  it('fixes the digits and period of a Steam code whatever the editor holds', () => {
    expect(totpParametersFrom({ algorithm: 'STEAM', digits: 8, period: '60' })).toEqual({ Algorithm: 'STEAM', Digits: 5, Period: 30 });
    expect(resolveTotpEntry(`steam://${SECRET}`, '')).toEqual({ secretKey: SECRET, name: '', ...STEAM });
    expect(hasCustomTotpParameters({ Algorithm: 'STEAM' })).toBe(true);
  });
});
