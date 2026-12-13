/**
 * Category 20: Items (requires API)
 */
import { test, expect } from '../fixtures';

test.describe('20. Items', () => {
  test.beforeEach(async ({ app, testUser }) => {
    await app.login(testUser.username, testUser.password);
  });

  test('20.1 should create an item', async ({ app }) => {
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

    await test.step('delete it via the confirmation dialog', async () => {
      await page.getByRole('button', { name: 'Delete item' }).click();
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
      await page.locator('#items-list-menu').click();
      await page.locator('#list-select').click();
      await card('Bulk one').click();
      await card('Bulk one').click();
      // Selection mode turned on from the menu stays open with nothing selected.
      await expect(page.locator('#selection-action-bar')).toContainText('0 selected');
      await card('Bulk one').click();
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
  test('20.9 should group custom fields in sections, move a field into a section and keep the sections on duplicate', async ({ app }) => {
    const { page } = app;
    await app.createItem('Section service');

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
     * Open the "+" menu in the title of a section of the item form.
     */
    const openSectionMenu = async (section: string): Promise<void> => {
      await formCard(section).getByRole('button', { name: 'Add Field', exact: true }).click();
    };

    /**
     * Add a field to a section with "Add Field" in its "+" menu.
     */
    const addField = async (section: string, name: string): Promise<void> => {
      await openSectionMenu(section);
      await page.getByRole('menuitem', { name: 'Add Field', exact: true }).click();
      await nameIt(name);
    };

    /**
     * Add a section after another with "Add Section" in its "+" menu; the rename dialog opens on its default name.
     */
    const addSectionAfter = async (section: string): Promise<void> => {
      await openSectionMenu(section);
      await page.getByRole('menuitem', { name: 'Add Section', exact: true }).click();
    };

    /**
     * Rename a section of the item form with the pencil in its title.
     */
    const renameSection = async (from: string, to: string): Promise<void> => {
      await formCard(from).getByRole('button', { name: 'Edit Section', exact: true }).click();
      await page.locator('#custom-field-label-input').fill(to);
      await page.getByRole('button', { name: 'Save', exact: true }).click();
    };

    await test.step('add a first section, fill it and add a second one', async () => {
      await page.getByRole('link', { name: 'Edit item' }).click();
      // "Custom Fields" in the "+" menu of the form adds a first section, and opens the dialog for its first field.
      await page.locator('[data-add-field-menu]').last().click();
      await page.locator('#add-custom-fields').click();
      await nameIt('Nickname');
      await expect(formCard('Custom Fields').getByLabel('Nickname')).toBeVisible();
      await page.getByLabel('Nickname').fill('Bobby');
      // From then on the form's "+" menu no longer offers custom fields, like notes; picking Notes closes the menu.
      await page.locator('[data-add-field-menu]').last().click();
      await expect(page.locator('#add-custom-fields')).toHaveCount(0);
      await page.getByRole('button', { name: 'Notes', exact: true }).click();
      // A further section comes from the "+" menu of a section, opens the rename dialog on its numbered default name, and stays empty.
      await addSectionAfter('Custom Fields');
      await expect(page.locator('#custom-field-label-input')).toHaveValue('Custom Fields (1)');
      await page.locator('#custom-field-label-input').fill('Passport');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(formCard('Passport')).toBeVisible();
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
      await formCard('Custom Fields').getByRole('button', { name: 'Delete', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Custom Fields', exact: true })).toHaveCount(0);
    });

    await test.step('drag a new section, with its field, above the other section', async () => {
      // "Custom Fields" is free again, since its section was deleted; cancelling the rename dialog keeps that name.
      await addSectionAfter('Passport');
      const renameDialog = page.locator('div').filter({ has: page.getByRole('heading', { name: 'Edit Section' }) }).filter({ has: page.getByRole('button', { name: 'Cancel' }) }).last();
      await renameDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await renameSection('Custom Fields', 'Bank');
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
      await formCard('Bank').getByRole('button', { name: 'Delete', exact: true }).click();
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
});
