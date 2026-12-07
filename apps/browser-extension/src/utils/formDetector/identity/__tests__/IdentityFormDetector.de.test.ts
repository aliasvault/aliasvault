import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

import { IdentityFormDetector } from '@/utils/formDetector/identity/IdentityFormDetector';
import { IdentityFormFiller } from '@/utils/formDetector/identity/IdentityFormFiller';

import { createMockIdentity } from './TestUtils';

describe('IdentityFormDetector German tests', () => {
  describe('A birth date field without a format hint', () => {
    /**
     * A checkout address form on a page in the given language, with a birth date text field named only by its label.
     */
    const createForm = (language: string): Document => new JSDOM(`<html lang="${language}"><body><fieldset>
      <label><input id="first" name="in-first-name" autocomplete="billing given-name" placeholder=" "><span>Vorname*</span></label>
      <label><input id="zip" name="in-zip-code" autocomplete="billing postal-code" placeholder=" "><span>PLZ*</span></label>
      <label><input id="city" name="in-city" autocomplete="billing address-level2" placeholder=" "><span>Stadt*</span></label>
      <label><input id="birthdate" name="in-birthdate" autocomplete="billing bday" placeholder=" "><span>Geburtsdatum*</span></label>
    </fieldset></body></html>`, { url: 'https://shop.example/checkout' }).window.document;

    it('should fill the birth date in the date format of the page language', async () => {
      const document = createForm('de');
      const form = new IdentityFormDetector(document, document.getElementById('first') as HTMLElement).getForm();
      expect(form.birthdateField.single?.id).toBe('birthdate');
      await new IdentityFormFiller(form, vi.fn()).fillFields(createMockIdentity());
      expect((document.getElementById('birthdate') as HTMLInputElement).value).toBe('01.02.1990');
    });

    // A bare "en" is used all over the world, so it does not decide between month first and day first.
    it.each([
      ['de-DE', 'dd.mm.yyyy'],
      ['nl', 'dd-mm-yyyy'],
      ['en-GB', 'dd/mm/yyyy'],
      ['en-US', 'mm/dd/yyyy'],
      ['en', 'yyyy-mm-dd'],
    ])('should take the date format of the page language %s', (language, format) => {
      const document = createForm(language);
      expect(new IdentityFormDetector(document, document.getElementById('first') as HTMLElement).getForm().birthdateField.format).toBe(format);
    });
  });
});
