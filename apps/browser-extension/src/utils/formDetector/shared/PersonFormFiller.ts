import { splitIsoDate } from '@aliasvault/client/utilities/DisplayFormat';

import { type FormFields } from '@/utils/formDetector/FormFields';
import { FormFiller, monthOptionTexts } from '@/utils/formDetector/FormFiller';

import { type BirthdateFields } from './BirthdateFields';
import { type GenderChoice } from './GenderFields';

import type { Gender } from '@aliasvault/models/identity';

/**
 * Click a page element the way a user does, with the pointer and mouse events before the click that custom controls listen to.
 */
function clickElement(element: HTMLElement): void {
  const view = element.ownerDocument.defaultView;
  if (view) {
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      element.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view }));
    }
  }
  element.click();
}

/**
 * Base class for the fillers of forms that ask about a person (an alias into a registration form, an identity into an address
 * form): fills their birth date and gender fields.
 */
export abstract class PersonFormFiller<TFields extends FormFields, TData> extends FormFiller<TFields, TData> {
  /**
   * Pick the option of the gender or title choice that stands for the gender, or write the gender into its text field. A gender
   * without such an option picks nothing.
   */
  protected fillGender(choice: GenderChoice, gender: Gender | undefined): void {
    if (!gender) {
      return;
    }
    if (choice.kind === 'text') {
      this.fillSelectOrInput(choice.control as HTMLInputElement, gender);
      return;
    }

    const option = choice.options[gender];
    if (!option || [choice.control, option].some(element => element.matches(':disabled'))) {
      return;
    }

    // A choice that already shows the gender is left alone, like any field (see isAlreadySet).
    const isNativeChosen = (option as HTMLOptionElement).selected || (option as HTMLInputElement).checked;
    if (isNativeChosen || ['aria-checked', 'aria-selected'].some(name => option.getAttribute(name) === 'true')) {
      return;
    }
    switch (choice.kind) {
      case 'select': {
        const select = choice.control as HTMLSelectElement;
        select.value = (option as HTMLOptionElement).value;
        this.triggerInputEvents(select);
        break;
      }
      case 'radio':
        (option as HTMLInputElement).checked = true;
        this.triggerInputEvents(option as HTMLInputElement);
        break;
      case 'customRadio':
        clickElement(option);
        break;
      case 'listbox':
        // A custom dropdown takes a pick the way a user makes it: open it, then click the option.
        if (choice.control.getAttribute('aria-expanded') !== 'true') {
          clickElement(choice.control);
        }
        clickElement(option);
        break;
    }
  }

  /**
   * Fill the birthdate fields with an ISO date ("1990-02-01"): the single field in its format, else the day, month and year fields.
   */
  protected fillBirthdate(fields: BirthdateFields, isoDate: string | undefined): void {
    // The date is split as text: new Date() gives the day before in some time zones.
    const { year, month, day } = splitIsoDate(isoDate);
    if (!year || !month || !day) {
      return;
    }

    const dayText = day.padStart(2, '0');
    const monthText = month.padStart(2, '0');
    if (fields.single) {
      this.fillSelectOrInput(fields.single, fields.format.replace('yyyy', year).replace('mm', monthText).replace('dd', dayText));
      return;
    }
    if (fields.day) {
      this.fillSelectOrInput(fields.day, dayText, [dayText, Number(day).toString()]);
    }
    if (fields.month) {
      this.fillSelectOrInput(fields.month, monthText, monthOptionTexts(Number(month)));
    }
    if (fields.year) {
      this.fillSelectOrInput(fields.year, year);
    }
  }
}
