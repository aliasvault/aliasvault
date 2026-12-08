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

  describe('An address addition field next to a house number field', () => {
    // Its label ("Address addition" in German) asks for the second address line (c/o, floor), not the house number addition.
    it('should be the second address line', () => {
      const { document } = new JSDOM(`<form>
        <label for="street">Straße</label><input id="street" name="street" type="text">
        <label for="number">Hausnummer</label><input id="number" name="housenumber" type="text">
        <label for="addition">Adresszusatz</label><input id="addition" name="field3" type="text">
        <label for="zip">PLZ</label><input id="zip" name="zip" type="text">
        <label for="city">Ort</label><input id="city" name="city" type="text">
      </form>`, { url: 'https://shop.example/' }).window;
      const form = new IdentityFormDetector(document, document.getElementById('street') as HTMLElement).getForm();
      expect(form.houseNumberAdditionField).toBeNull();
      expect(form.addressLine2Field?.id).toBe('addition');
    });
  });
});
