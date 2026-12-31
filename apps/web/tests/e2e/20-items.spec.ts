/**
 * Category 20: Items (requires API)
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { test, expect } from '../fixtures';

import type { Locator } from '@playwright/test';

test.describe('20. Items', () => {
  test.beforeEach(async ({ app, testUser }) => {
    await app.login(testUser.username, testUser.password);
  });

  test('20.1 should create an item', async ({ app }) => {
    await test.step('the create dialog stays open when a drag from its input ends outside, and closes on a press outside', async () => {
      const { page } = app;
      const nameInput = page.locator('#serviceName');
      await page.locator('#quickIdentityButton').click();
      await nameInput.hover();
      await page.mouse.down();
      await page.mouse.move(5, 5);
      await page.mouse.up();
      await expect(nameInput).toBeVisible();
      await page.mouse.down();
      await expect(nameInput).toHaveCount(0);
      await page.mouse.up();
    });

    await app.createItem('Test Service');

    await test.step('the item shows in the vault list', async () => {
      await app.openVault();
      await expect(app.page.getByText('Test Service', { exact: true })).toBeVisible();
    });
  });

  test('20.2 should edit an item', async ({ app }) => {
    const { page } = app;
    await app.createItem('Item service before');

    await test.step('rename the item', async () => {
      await page.getByRole('link', { name: 'Edit item' }).click();
      await expect(page).toHaveURL(/\/edit$/);
      await page.locator('#service-name').fill('Item service after');
      await app.saveItemButton().click();
    });

    await test.step('the view page shows the new name', async () => {
      await expect(page.getByText('Item updated successfully')).toBeVisible();
      await app.expectItemView('Item service after');
      await expect(page.getByText('Item service before')).toHaveCount(0);
    });
  });

  test('20.3 should delete an item', async ({ app }) => {
    const { page } = app;
    await app.createItem('Item to delete');

    await test.step('delete it from the view page menu via the confirmation dialog', async () => {
      await page.locator('#item-view-menu').click();
      await page.locator('#item-menu-delete').click();
      await page.getByRole('button', { name: 'Yes, I\'m sure' }).click();
    });

    await test.step('the item is gone from the vault list', async () => {
      await expect(page).toHaveURL(/\/items$/);
      await expect(page.getByText('Item successfully deleted.')).toBeVisible();
      await expect(page.getByText('Item to delete', { exact: true })).toHaveCount(0);
    });
  });

  test('20.4 should restore fields after switching the item type back', async ({ app }) => {
    const { page } = app;
    await app.createItem('Type switch service');

    /**
     * Pick another item type on the edit form.
     */
    const switchType = async (type: string): Promise<void> => {
      await page.locator('#itemTypeSelectorToggle').click();
      await page.locator(`#itemTypeSelector_${type}`).click();
    };

    await test.step('make it an alias and fill in the alias fields', async () => {
      await page.getByRole('link', { name: 'Edit item' }).click();
      await expect(page).toHaveURL(/\/edit$/);
      await switchType('Alias');
      await page.locator('#alias-first-name').fill('Jane');
      await page.locator('#alias-last-name').fill('Switcher');
      await page.locator('#username').fill('jswitch');
    });

    await test.step('switching to login drops the alias fields only', async () => {
      await app.pause();
      await switchType('Login');
      await expect(page.locator('#alias-first-name')).toHaveCount(0);
      await expect(page.locator('#username')).toHaveValue('jswitch');
    });

    await test.step('switching to note drops the login fields', async () => {
      await app.pause();
      await switchType('Note');
      await expect(page.locator('#username')).toHaveCount(0);
    });

    await test.step('switching back to alias restores every field', async () => {
      await app.pause();
      await switchType('Alias');
      await app.pause();
      await expect(page.locator('#alias-first-name')).toHaveValue('Jane');
      await expect(page.locator('#alias-last-name')).toHaveValue('Switcher');
      await expect(page.locator('#username')).toHaveValue('jswitch');
    });

    await test.step('the restored fields are saved', async () => {
      await app.saveItemButton().click();
      await expect(page.getByText('Item updated successfully')).toBeVisible();
      await page.getByRole('link', { name: 'Edit item' }).click();
      await expect(page.locator('#alias-first-name')).toHaveValue('Jane');
      await expect(page.locator('#username')).toHaveValue('jswitch');
    });
  });

  test('20.5 should move and delete several items at once', async ({ app }) => {
    const { page } = app;
    const folderName = 'Bulk folder';
    await app.createItem('Bulk one');
    await app.createItem('Bulk two');
    await app.createItem('Bulk keep');

    /**
     * The card of an item in the vault list.
     */
    const card = (name: string): ReturnType<typeof page.locator> => page.locator('.credential-card', { hasText: name });

    await test.step('create a folder', async () => {
      await app.openVault();
      await page.locator('#new-folder-button').click();
      await page.locator('#folder-name').fill(folderName);
      await page.locator('#folder-name').press('Enter');
      await expect(page.getByRole('button', { name: folderName })).toBeVisible();
    });

    await test.step('select two items and move them into the folder', async () => {
      await card('Bulk one').click({ modifiers: ['ControlOrMeta'] });
      await card('Bulk two').click();
      await expect(page.locator('#selection-action-bar')).toContainText('2 selected');
      await page.locator('#selection-move').click();
      await page.getByRole('button', { name: folderName }).last().click();
      await expect(page.getByText('Moved 2 items')).toBeVisible();
      await expect(page.locator('#selection-action-bar')).toHaveCount(0);
      await expect(card('Bulk one')).toHaveCount(0);
      await expect(card('Bulk keep')).toBeVisible();
    });

    await test.step('the folder holds both items', async () => {
      await app.openFolder(folderName);
      await expect(card('Bulk one')).toBeVisible();
      await expect(card('Bulk two')).toBeVisible();
    });

    await test.step('selection mode entered by Ctrl/Cmd+click closes when the last item is deselected', async () => {
      await card('Bulk one').click({ modifiers: ['ControlOrMeta'] });
      await expect(page.locator('#selection-action-bar')).toContainText('1 selected');
      await card('Bulk one').click({ modifiers: ['ControlOrMeta'] });
      await expect(page.locator('#selection-action-bar')).toHaveCount(0);
    });

    await test.step('select all in the folder and delete', async () => {
      const bar = page.locator('#selection-action-bar');
      await card('Bulk one').click({ modifiers: ['ControlOrMeta'] });
      await bar.getByRole('button', { name: 'Select all' }).click();
      await expect(bar).toContainText('2 selected');
      await expect(bar.getByRole('button', { name: 'Select all' })).toBeDisabled();
      await page.locator('#selection-delete').click();
      await expect(page.getByRole('heading', { name: 'Delete 2 items?' })).toBeVisible();
      await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
      await expect(page.getByText('Deleted 2 items')).toBeVisible();
      await expect(card('Bulk one')).toHaveCount(0);
      await expect(card('Bulk two')).toHaveCount(0);
    });
  });

  test('20.6 should add, clear and remove website URLs', async ({ app }) => {
    const { page } = app;
    const urlRows = page.locator('input[id^="service-url-"]');
    const removeButtons = urlRows.locator('xpath=following-sibling::button');
    await app.createItem('Url rows service');
    await page.getByRole('link', { name: 'Edit item' }).click();
    await expect(page).toHaveURL(/\/edit$/);
    await expect(urlRows).toHaveCount(1);

    await test.step('add a second URL; the new row gets the focus', async () => {
      await urlRows.nth(0).fill('https://one.example');
      await page.locator('#add-service-url').click();
      await expect(urlRows.nth(1)).toBeFocused();
      await page.keyboard.type('https://two.example');
      await expect(removeButtons).toHaveCount(2);
    });

    await test.step('a cleared row stays until it is removed', async () => {
      await urlRows.nth(0).fill('');
      await expect(urlRows).toHaveCount(2);
      await removeButtons.nth(0).click();
      await expect(urlRows).toHaveCount(1);
      await expect(urlRows.nth(0)).toHaveValue('https://two.example');
      await expect(removeButtons).toHaveCount(1);
    });

    await test.step('the last row can be removed too, and added back', async () => {
      await removeButtons.nth(0).click();
      await expect(urlRows).toHaveCount(0);
      await page.locator('#add-service-url').click();
      await expect(urlRows.nth(0)).toBeFocused();
      await urlRows.nth(0).fill('https://two.example');
    });

    await test.step('the saved item holds the remaining URL', async () => {
      await app.saveItemButton().click();
      await app.expectItemView('Url rows service');
      await expect(page.getByText('https://two.example')).toBeVisible();
      await expect(page.getByText('https://one.example')).toHaveCount(0);
    });
  });

  test('20.7 should create an identity from the list of all item types', async ({ app }) => {
    const { page } = app;

    // An empty vault shows the welcome card instead of the filter's empty state.
    await app.createItem('Login next to identity');

    await test.step('the empty identities filter offers to add a new identity', async () => {
      await app.openVault();
      await page.locator('h1', { hasText: 'Vault' }).click();
      await page.locator('#item-filter-types').click();
      await page.locator('#item-filter-type-Identity').click();
      await expect(page.getByText("Name, address and contact details for you or your family.")).toBeVisible();
      await page.getByRole('button', { name: 'Add new identity' }).click();
      await expect(page.locator('#identity-first-name')).toBeVisible();
    });

    await test.step('"More" in quick create opens the list of all types', async () => {
      await page.locator('#topBarQuickCreateButton').click();
      await page.locator('#quickIdentityType_more').click();
      await expect(page.locator('#itemTypePicker')).toBeVisible();
      await expect(page.locator('#select-item-type-CreditCard')).toContainText('A credit or debit card with its number, expiry date and security code');
      await page.locator('#select-item-type-Identity').click();
      await expect(page.locator('#identity-first-name')).toBeVisible();
      await page.locator('#service-name').fill('Me');
    });

    await test.step('fill in the default identity fields and save', async () => {
      await page.locator('#identity-first-name').fill('Jane');
      await page.locator('#identity-last-name').fill('Doe');
      await page.locator('#identity-address-line1').fill('Main Street 1');
      await page.locator('#identity-postal-code').fill('1234 AB');
      await page.locator('#identity-city').fill('Amsterdam');
      await expect(page.locator('#identity-address-line2')).toHaveCount(0);
      await app.saveItemButton().click();
      await expect(page.getByText('Item created successfully')).toBeVisible();
      await app.expectItemView('Me');
    });

    await test.step('the item page shows the filled sections only', async () => {
      await expect(page.getByRole('heading', { name: 'Personal' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Address' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Contact' })).toHaveCount(0);
      await expect(page.locator('#identity-city')).toHaveValue('Amsterdam');
    });

    await test.step('the list shows the full name under the identity', async () => {
      await app.openVault();
      await expect(page.locator('.credential-card', { hasText: 'Me' }).getByText('Jane Doe')).toBeVisible();
    });
  });

  test('20.8 should pick the identifier of a new login with the switcher, and add the other one from the "+" menu', async ({ app }) => {
    const { page } = app;

    await test.step('create an identity with an email', async () => {
      await page.locator('#topBarQuickCreateButton').click();
      await page.locator('#quickIdentityType_more').click();
      await page.locator('#select-item-type-Identity').click();
      await page.locator('#service-name').fill('Me');
      await page.locator('#identity-first-name').fill('Jane');
      await page.locator('#identity-email').fill('jane@example.com');
      await app.saveItemButton().click();
      await expect(page.getByText('Item created successfully')).toBeVisible();
    });

    await test.step('a new login starts on the username under the switcher, and "+ Email" adds the email next to it', async () => {
      await page.locator('#topBarQuickCreateButton').click();
      await page.locator('#serviceName').fill('Shop');
      await page.locator('#quickIdentitySubmit').click();
      await expect(page.locator('#username')).toBeVisible();
      await expect(page.locator('#email')).toHaveCount(0);
      await app.addLoginField('email');
      await expect(page.locator('#login-identifier-username')).toHaveCount(0);
      await page.locator('#username').fill('jane');
      await page.getByRole('button', { name: 'jane@example.com' }).click();
      await expect(page.locator('#email')).toHaveValue('jane@example.com');
      await app.saveItemButton().click();
      await expect(page.getByText('Item created successfully')).toBeVisible();
    });

    await test.step('on another new login, Alias generates an address and Email offers the identity email', async () => {
      await page.locator('#topBarQuickCreateButton').click();
      await page.locator('#serviceName').fill('Shop two');
      await page.locator('#quickIdentitySubmit').click();
      await page.locator('#login-identifier-alias').click();
      await expect(page.locator('#email')).not.toHaveValue('');
      await expect(page.locator('#username')).toHaveCount(0);
      await page.locator('#login-identifier-email').click();
      await page.getByRole('button', { name: 'jane@example.com' }).click();
      await expect(page.locator('#email')).toHaveValue('jane@example.com');
      await expect(page.getByRole('button', { name: 'jane@example.com' })).toHaveCount(0);
      await app.saveItemButton().click();
      await expect(page.getByText('Item created successfully')).toBeVisible();
    });

    await test.step('editing shows the email under the switcher, and "+ Username" adds the username next to it', async () => {
      await page.getByRole('link', { name: 'Edit item' }).click();
      await expect(page.locator('#email')).toHaveValue('jane@example.com');
      await expect(page.locator('#login-identifier-username')).toBeVisible();
      await expect(page.locator('#username')).toHaveCount(0);
      await page.locator('#login-identifier-username').click();
      await expect(page.locator('#username')).toHaveValue('jane@example.com');
      await expect(page.locator('#email')).toHaveCount(0);
      await page.locator('#login-identifier-email').click();
      await expect(page.locator('#email')).toHaveValue('jane@example.com');
      await app.addLoginField('username');
      await expect(page.locator('#login-identifier-username')).toHaveCount(0);
      await page.locator('#username').fill('jane');
      await expect(page.locator('#add-field-menu-Login')).toHaveCount(0);
      await app.saveItemButton().click();
      await expect(page.getByText('Item updated successfully')).toBeVisible();
    });
  });
  test('20.9 should group custom fields in sections, move a field into a section, duplicate a section and keep the sections on duplicate', async ({ app }) => {
    const { page } = app;
    await app.createItem('Section service');

    /**
     * The Cancel button of the open dialog; the page header has a Cancel button of its own.
     */
    const dialogCancel = (): Locator => page.getByRole('button', { name: 'Cancel', exact: true }).last();

    /**
     * Name the new field or section in the open dialog and confirm.
     */
    const nameIt = async (name: string): Promise<void> => {
      await page.locator('#custom-field-label-input').fill(name);
      await page.getByRole('button', { name: 'Add', exact: true }).click();
    };

    /**
     * The card of a section on the item page, by its title.
     */
    const card = (title: string): ReturnType<typeof page.locator> => page.locator('div').filter({ has: page.getByRole('heading', { name: title, exact: true }) }).last();

    /**
     * The card of a section on the item form, by its title.
     */
    const formCard = (title: string): ReturnType<typeof page.locator> => page.locator('[data-drag-block]').filter({ has: page.getByRole('heading', { name: title, exact: true }) });

    /**
     * Drag a field label or section title to a point given by a target element's box.
     */
    const drag = async (handle: ReturnType<typeof page.locator>, target: ReturnType<typeof page.locator>, at: (box: { x: number; y: number; width: number; height: number }) => { x: number; y: number }): Promise<void> => {
      await handle.hover();
      const from = (await handle.boundingBox())!;
      await page.mouse.down();
      await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 5 });
      const point = at((await target.boundingBox())!);
      await page.mouse.move(point.x, point.y, { steps: 10 });
      await page.mouse.up();
    };

    /**
     * Add a section at the end with "Custom Fields" in the "+" menu of the form.
     */
    const addSection = async (): Promise<void> => {
      await page.locator('[data-add-field-menu]').last().click();
      await page.locator('#add-custom-fields').click();
    };

    /**
     * Add a field to a section: with the "Add Custom Field" button of an empty section, else with the "+" in its title.
     */
    const addField = async (section: string, name: string): Promise<void> => {
      await formCard(section).getByRole('button', { name: /^Add (Custom )?Field$/ }).click();
      await nameIt(name);
    };

    /**
     * Pick an entry in the "more" menu in the title of a section of the item form.
     */
    const sectionMenu = async (section: string, entry: string): Promise<void> => {
      await formCard(section).locator('[data-section]').getByRole('button', { name: 'More options', exact: true }).click();
      await page.getByRole('menuitem', { name: entry, exact: true }).click();
    };

    /**
     * Rename a section of the item form with "Edit" in its "more" menu.
     */
    const renameSection = async (from: string, to: string): Promise<void> => {
      await sectionMenu(from, 'Edit');
      await page.locator('#custom-field-label-input').fill(to);
      await page.getByRole('button', { name: 'Save', exact: true }).click();
    };

    await test.step('add a first section, fill it and add a second one', async () => {
      await page.getByRole('link', { name: 'Edit item' }).click();
      // "Custom Fields" in the "+" menu of the form adds a first section, empty: its "+" is a full-width button in the card.
      await addSection();
      await expect(formCard('Custom Fields').getByRole('button', { name: 'Add Field', exact: true })).toHaveCount(0);
      await addField('Custom Fields', 'Nickname');
      await expect(formCard('Custom Fields').getByLabel('Nickname')).toBeVisible();
      await expect(formCard('Custom Fields').getByRole('button', { name: 'Add Custom Field', exact: true })).toHaveCount(0);
      await page.getByLabel('Nickname').fill('Bobby');
      // A further section comes from the same menu, and is only added once named: Add stays off without a name, Cancel adds nothing.
      await addSection();
      await expect(page.locator('#custom-field-label-input')).toHaveValue('');
      await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
      await dialogCancel().click();
      await expect(page.locator('[data-section] h3')).toHaveText(['Custom Fields']);
      await addSection();
      // Enter confirms the dialog, and must not submit the item form around it.
      await page.locator('#custom-field-label-input').fill('Passport');
      await page.locator('#custom-field-label-input').press('Enter');
      await expect(page.locator('[data-section] h3')).toHaveText(['Custom Fields', 'Passport']);
      await addField('Passport', 'Number');
      await formCard('Passport').getByLabel('Number').fill('X123');
      await app.saveItemButton().click();
      await expect(page.getByText('Item updated successfully')).toBeVisible();
    });

    await test.step('the item page shows each section as its own card', async () => {
      await expect(card('Passport')).toContainText('Number');
      await expect(card('Passport')).not.toContainText('Nickname');
      await expect(card('Custom Fields')).toContainText('Nickname');
    });

    await test.step('drag the field into the other section; the section left empty is kept on save', async () => {
      await page.getByRole('link', { name: 'Edit item' }).click();
      await expect(page.getByLabel('Nickname')).toHaveValue('Bobby');
      // Tall enough that the field and its drop spot are both on screen, so the drag needs no scrolling.
      await page.setViewportSize({ width: 1280, height: 1200 });
      // Dropped on the lower part of the last field of the section, so below it.
      await drag(page.getByText('Nickname', { exact: true }), formCard('Passport').getByLabel('Number'), box => ({ x: box.x + 20, y: box.y + box.height - 4 }));
      await expect(formCard('Passport').getByLabel('Nickname')).toHaveValue('Bobby');
      await app.saveItemButton().click();
      await expect(page.getByText('Item updated successfully')).toBeVisible();
      await expect(card('Passport')).toContainText('Nickname');
      await page.getByRole('link', { name: 'Edit item' }).click();
      await expect(page.getByLabel('Nickname')).toHaveValue('Bobby');
      await expect(formCard('Custom Fields')).toBeVisible();
      // An empty section is deleted without asking.
      await sectionMenu('Custom Fields', 'Delete');
      await expect(page.getByRole('heading', { name: 'Custom Fields', exact: true })).toHaveCount(0);
    });

    await test.step('drag a new section, with its field, above the other section', async () => {
      await addSection();
      await nameIt('Banking');
      await renameSection('Banking', 'Bank');
      await addField('Bank', 'IBAN');
      await addField('Bank', 'SWIFT');
      await formCard('Bank').getByLabel('IBAN').fill('NL00BANK0123456789');
      await drag(page.getByRole('heading', { name: 'Bank', exact: true }), page.getByRole('heading', { name: 'Passport', exact: true }), box => ({ x: box.x + 30, y: box.y - 10 }));
      await expect(page.locator('[data-section] h3')).toHaveText(['Bank', 'Passport']);
      await expect(formCard('Bank').getByLabel('IBAN')).toHaveValue('NL00BANK0123456789');
      await app.saveItemButton().click();
      await expect(page.getByText('Item updated successfully')).toBeVisible();
      await expect(page.getByRole('heading', { level: 3 }).filter({ hasText: /^(Bank|Passport)$/ })).toHaveText(['Bank', 'Passport']);
    });

    await test.step('a duplicate keeps the section with its fields', async () => {
      await app.openVault();
      await page.locator('.credential-card', { hasText: 'Section service' }).click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();
      await expect(page.getByText('Item duplicated successfully.')).toBeVisible();
      await page.locator('.credential-card', { hasText: 'Section service (1)' }).click();
      await app.expectItemView('Section service (1)');
      await expect(card('Passport')).toContainText('Number');
      await expect(card('Passport')).toContainText('Nickname');
      await expect(card('Bank')).toContainText('IBAN');
    });

    await test.step('deleting a section with fields asks first, then deletes its fields too', async () => {
      await page.getByRole('link', { name: 'Edit item' }).click();
      await sectionMenu('Bank', 'Delete');
      // The confirm dialog: the innermost element that holds both its title and its buttons.
      const dialog = page.locator('div').filter({ has: page.getByRole('heading', { name: 'Delete section "Bank"?' }) }).filter({ has: page.getByRole('button', { name: 'Cancel' }) }).last();
      await expect(dialog).toContainText('All fields in this section will also be deleted.');
      await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Bank', exact: true })).toHaveCount(0);
      await expect(page.getByLabel('IBAN')).toHaveCount(0);
      await expect(page.getByLabel('SWIFT')).toHaveCount(0);
      await app.saveItemButton().click();
      await expect(page.getByText('Item updated successfully')).toBeVisible();
      await expect(card('Passport')).toContainText('Nickname');
      await expect(page.getByText('IBAN', { exact: true })).toHaveCount(0);
    });

    await test.step('duplicating a section adds its fields without their values right after it', async () => {
      await page.getByRole('link', { name: 'Edit item' }).click();
      // The copy is only added once named; the name dialog starts on the name of the section it copies.
      await sectionMenu('Passport', 'Duplicate');
      await expect(page.locator('#custom-field-label-input')).toHaveValue('Passport');
      await dialogCancel().click();
      await expect(page.locator('[data-section] h3')).toHaveText(['Passport']);
      await sectionMenu('Passport', 'Duplicate');
      await nameIt('Visa');
      await expect(page.locator('[data-section] h3')).toHaveText(['Passport', 'Visa']);
      await expect(formCard('Visa').getByLabel('Number')).toHaveValue('');
      await expect(formCard('Visa').getByLabel('Nickname')).toHaveValue('');
      await expect(formCard('Passport').getByLabel('Number')).toHaveValue('X123');
      // A field is edited from its own "more" menu.
      await formCard('Visa').locator('[data-drag-block]').filter({ hasText: 'Nickname' }).getByRole('button', { name: 'More options', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
      await page.locator('#custom-field-label-input').fill('Visa type');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(formCard('Visa').getByLabel('Visa type')).toHaveValue('');
      await formCard('Visa').getByLabel('Number').fill('V456');
      await app.saveItemButton().click();
      await expect(page.getByText('Item updated successfully')).toBeVisible();
      // The item page shows the filled field of the copy, and hides the one left empty.
      await expect(card('Visa')).toContainText('Number');
      await expect(card('Visa')).not.toContainText('Visa type');
      await expect(card('Passport')).toContainText('Nickname');
    });

    await test.step('the "more" menu moves a section a step with its fields, and greys out a move it cannot make', async () => {
      await page.getByRole('link', { name: 'Edit item' }).click();
      await sectionMenu('Visa', 'Move Up');
      await expect(page.locator('[data-section] h3')).toHaveText(['Visa', 'Passport']);
      await expect(formCard('Visa').getByLabel('Number')).toHaveValue('V456');
      await formCard('Visa').locator('[data-section]').getByRole('button', { name: 'More options', exact: true }).click();
      await expect(page.getByRole('menuitem', { name: 'Move Up', exact: true })).toBeDisabled();
      await page.getByRole('menuitem', { name: 'Move Down', exact: true }).click();
      await expect(page.locator('[data-section] h3')).toHaveText(['Passport', 'Visa']);
    });
  });

  test('20.10 should move an item into a folder from its menu and by dragging it onto the folder', async ({ app }) => {
    const { page } = app;
    await app.createItem('Menu move');
    await app.createItem('Drag move');

    /**
     * The card of an item in the vault list.
     */
    const card = (name: string): ReturnType<typeof page.locator> => page.locator('.credential-card', { hasText: name });

    await test.step('create two folders', async () => {
      await app.openVault();
      for (const name of ['Menu folder', 'Drag folder']) {
        await page.locator('#new-folder-button').click();
        await page.locator('#folder-name').fill(name);
        await page.locator('#folder-name').press('Enter');
        await expect(page.getByRole('button', { name })).toBeVisible();
      }
    });

    await test.step('move an item with "Move" in its menu', async () => {
      await card('Menu move').click({ button: 'right' });
      await page.locator('#item-menu-move').click();
      await page.getByRole('button', { name: 'Menu folder' }).last().click();
      await expect(page.getByText('Moved 1 item to Menu folder')).toBeVisible();
      await expect(card('Menu move')).toHaveCount(0);
    });

    await test.step('move an item by dragging it onto a folder', async () => {
      await card('Drag move').getByText('Drag move', { exact: true }).dragTo(page.getByRole('button', { name: 'Drag folder' }));
      await expect(page.getByText('Moved 1 item to Drag folder')).toBeVisible();
      await expect(card('Drag move')).toHaveCount(0);
    });

    await test.step('each folder holds its item', async () => {
      await app.openFolder('Menu folder');
      await expect(card('Menu move')).toBeVisible();
      await app.openFolder('Drag folder');
      await expect(card('Drag move')).toBeVisible();
    });
  });

  test('20.11 should create a hidden Wi-Fi item and show its QR code', async ({ app }) => {
    const { page } = app;

    await test.step('create a Wi-Fi item from the list of all types', async () => {
      await app.openVault();
      await page.locator('#topBarQuickCreateButton').click();
      await page.locator('#quickIdentityType_more').click();
      await page.locator('#select-item-type-Wifi').click();
      await page.locator('#service-name').fill('Home network');
      await page.locator('#wifi-ssid').fill('HomeNet');
      await page.locator('#wifi-password').fill('wifi;secret');
      await page.locator('#wifi-hidden').click();
      await expect(page.locator('#wifi-hidden')).toHaveAttribute('aria-checked', 'true');
      await app.saveItemButton().click();
      await app.expectItemView('Home network');
    });

    await test.step('the QR code button opens the join QR code', async () => {
      await expect(page.locator('#wifi-ssid')).toHaveValue('HomeNet');
      await expect(page.locator('#wifi-hidden')).toContainText('Yes');
      await page.locator('#show-wifi-qr-code').click();
      await expect(page.locator('#wifi-qr-code')).toBeVisible();
      await expect(page.locator('#wifi-qr-code-modal')).toContainText('HomeNet');
      await page.keyboard.press('Escape');
      await expect(page.locator('#wifi-qr-code')).toHaveCount(0);
    });

    await test.step('the list shows the network name under the item', async () => {
      await app.openVault();
      await expect(page.locator('.credential-card', { hasText: 'Home network' }).getByText('HomeNet')).toBeVisible();
    });
  });

  test('20.12 should let a note drop its notes field and open without it once it holds custom fields', async ({ app }) => {
    const { page } = app;

    /**
     * The remove button of the notes section on the form.
     */
    const removeNotes = (): ReturnType<typeof page.locator> => page.locator('div').filter({ has: page.getByRole('heading', { name: 'Notes', exact: true }) }).last().getByTitle('Delete');

    await test.step('a new note opens with the notes field, which can be removed and added back', async () => {
      await app.openVault();
      await page.locator('#topBarQuickCreateButton').click();
      await page.locator('#quickIdentityType_more').click();
      await page.locator('#select-item-type-Note').click();
      await page.locator('#service-name').fill('Fields only');
      await expect(page.locator('#notes')).toBeVisible();
      await removeNotes().click();
      await expect(page.locator('#notes')).toHaveCount(0);
      await page.locator('[data-add-field-menu]').last().click();
      await page.getByRole('button', { name: 'Notes', exact: true }).click();
      await expect(page.locator('#notes')).toBeVisible();
      await removeNotes().click();
    });

    await test.step('save it with a custom field only', async () => {
      await page.locator('[data-add-field-menu]').last().click();
      await page.locator('#add-custom-fields').click();
      await page.getByRole('button', { name: 'Add Custom Field', exact: true }).click();
      await page.locator('#custom-field-label-input').fill('Locker code');
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      await page.getByLabel('Locker code').fill('1234');
      await app.saveItemButton().click();
      await app.expectItemView('Fields only');
    });

    await test.step('editing it shows no notes field until it is added', async () => {
      await page.getByRole('link', { name: 'Edit item' }).click();
      await expect(page.getByLabel('Locker code')).toHaveValue('1234');
      await expect(page.locator('#notes')).toHaveCount(0);
      await page.locator('[data-add-field-menu]').last().click();
      await page.getByRole('button', { name: 'Notes', exact: true }).click();
      await expect(page.locator('#notes')).toBeVisible();
    });
  });

  test('20.13 should start a selection from the item menu', async ({ app }) => {
    const { page } = app;
    await app.createItem('Select me');

    const card = page.locator('.credential-card', { hasText: 'Select me' });
    const bar = page.locator('#selection-action-bar');

    await test.step('"Select" in the item menu starts a selection', async () => {
      await app.openVault();
      await card.click({ button: 'right' });
      await page.locator('#item-menu-select').click();
      await expect(bar).toContainText('1 selected');
      await card.click({ button: 'right' });
      await expect(page.locator('#item-menu-delete')).toBeVisible();
      await expect(page.locator('#item-menu-select')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await card.click();
      await expect(bar).toHaveCount(0);
    });
  });

  test('20.14 should move an item to a parent folder and the root by dragging it onto the breadcrumbs', async ({ app }) => {
    const { page } = app;
    await app.createItem('Travels up');

    const card = page.locator('.credential-card', { hasText: 'Travels up' });
    const breadcrumb = page.locator('nav').filter({ has: page.locator('a[href^="/items?"]') });

    /**
     * The pill of a folder in the list.
     */
    const pill = (name: string): ReturnType<typeof page.locator> => page.locator('[data-folder-pill]', { hasText: name });

    /**
     * Create a folder in the folder that is open.
     */
    const createFolder = async (name: string): Promise<void> => {
      await page.locator('#new-folder-button').click();
      await page.locator('#folder-name').fill(name);
      await page.locator('#folder-name').press('Enter');
      await expect(pill(name)).toBeVisible();
    };

    await test.step('drag the item down into a subfolder', async () => {
      await app.openVault();
      await createFolder('Parent');
      await card.getByText('Travels up', { exact: true }).dragTo(pill('Parent'));
      await expect(card).toHaveCount(0);
      await pill('Parent').click();
      await expect(card).toBeVisible();
      await createFolder('Child');
      await card.getByText('Travels up', { exact: true }).dragTo(pill('Child'));
      await expect(card).toHaveCount(0);
      await pill('Child').click();
      await expect(card).toBeVisible();
    });

    await test.step('drag it onto the parent folder in the breadcrumbs', async () => {
      await card.getByText('Travels up', { exact: true }).dragTo(breadcrumb.getByRole('link', { name: 'Parent' }));
      await expect(card).toHaveCount(0);
      await breadcrumb.getByRole('link', { name: 'Parent' }).click();
      await expect(card).toBeVisible();
    });

    await test.step('drag it onto the home breadcrumb, which moves it out of every folder', async () => {
      await card.getByText('Travels up', { exact: true }).dragTo(breadcrumb.getByRole('link').first());
      await expect(card).toHaveCount(0);
      await breadcrumb.getByRole('link').first().click();
      await expect(pill('Parent')).toBeVisible();
      await expect(card).toBeVisible();
    });
  });

  test('20.15 should edit and delete a folder from its menu without opening it', async ({ app }) => {
    const { page } = app;

    /**
     * The pill of a folder in the list.
     */
    const pill = (name: string): ReturnType<typeof page.locator> => page.locator('[data-folder-pill]', { hasText: name });

    /**
     * Create a folder in the folder that is open.
     */
    const createFolder = async (name: string): Promise<void> => {
      await page.locator('#new-folder-button').click();
      await page.locator('#folder-name').fill(name);
      await page.locator('#folder-name').press('Enter');
      await expect(pill(name)).toBeVisible();
    };

    await test.step('create a folder with a subfolder', async () => {
      await app.openVault();
      await createFolder('Parent');
      await pill('Parent').click();
      await createFolder('Child');
      await app.openVault();
    });

    await test.step('rename a folder from its menu without opening it', async () => {
      await pill('Parent').click({ button: 'right' });
      await page.locator('#folder-menu-edit').click();
      await expect(page.locator('#folder-name')).toHaveValue('Parent');
      await page.locator('#folder-name').fill('Renamed');
      await page.locator('#folder-name').press('Enter');
      await expect(pill('Renamed')).toBeVisible();
      await expect(pill('Parent')).toHaveCount(0);
    });

    await test.step('delete a subfolder from its menu and stay in the open folder', async () => {
      await pill('Renamed').click();
      await expect(pill('Child')).toBeVisible();
      const url = page.url();
      await pill('Child').click({ button: 'right' });
      await page.locator('#folder-menu-delete').click();
      await page.getByRole('button', { name: 'Items will be moved to the parent folder.' }).click();
      await expect(pill('Child')).toHaveCount(0);
      expect(page.url()).toBe(url);
    });
  });

  test('20.16 should accept attachments up to the upload limit of the server', async ({ app, testUser }) => {
    test.slow();
    const { page } = app;
    const itemName = 'Large attachments';
    const files = ['first.bin', 'second.bin'].map(name => ({ name, mimeType: 'application/octet-stream', buffer: randomBytes(12 * 1024 * 1024) }));

    await test.step('open the attachments of a new login', async () => {
      await app.createLogin(itemName);
      await page.getByRole('link', { name: 'Edit item' }).click();
      await page.locator('[data-add-field-menu]').last().click();
      await page.getByRole('button', { name: 'Attachments', exact: true }).click();
    });

    await test.step('a file over the limit of the server is refused', async () => {
      await page.route('**/v2/status/public', async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, json: { ...await response.json(), maxUploadSizeMb: 11 } });
      });
      await page.locator('input[type="file"]').setInputFiles(files[0]);
      await expect(page.getByText('File size exceeds 11MB limit.', { exact: false })).toBeVisible();
      await expect(page.getByText(files[0].name, { exact: false })).toHaveCount(0);
      await page.unroute('**/v2/status/public');
    });

    await test.step('files within the limit are saved', async () => {
      await page.locator('input[type="file"]').setInputFiles(files);
      for (const file of files) {
        await expect(page.getByText(file.name, { exact: false })).toBeVisible();
      }
      await app.saveItemButton().click();
      await expect(page.getByText('Item updated successfully')).toBeVisible({ timeout: 60_000 });
    });

    await test.step('the files are complete after a new login', async () => {
      await app.logout();
      await app.login(testUser.username, testUser.password);
      await app.openVault();
      await page.locator('.credential-card', { hasText: itemName }).click();
      for (const file of files) {
        const download = page.waitForEvent('download');
        await page.getByTitle(file.name).click();
        expect(readFileSync(await (await download).path()).equals(file.buffer)).toBe(true);
      }
    });
  });
});
