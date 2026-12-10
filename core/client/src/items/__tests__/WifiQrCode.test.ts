import { describe, expect, it } from 'vitest';

import { buildWifiQrCodeText } from '../WifiQrCode';

describe('buildWifiQrCodeText', () => {
  it('writes the network name and password', () => {
    expect(buildWifiQrCodeText('Home', 'secret123')).toBe('WIFI:T:WPA;S:Home;P:secret123;;');
  });

  it('writes an open network when there is no password', () => {
    expect(buildWifiQrCodeText('Guest', '')).toBe('WIFI:T:nopass;S:Guest;;');
  });

  it('marks a hidden network', () => {
    expect(buildWifiQrCodeText('Home', 'secret123', true)).toBe('WIFI:T:WPA;S:Home;P:secret123;H:true;;');
    expect(buildWifiQrCodeText('Guest', '', true)).toBe('WIFI:T:nopass;S:Guest;H:true;;');
  });

  it('escapes the special characters', () => {
    expect(buildWifiQrCodeText('My;Net', 'a:b,c"d\\e')).toBe('WIFI:T:WPA;S:My\\;Net;P:a\\:b\\,c\\"d\\\\e;;');
  });
});
