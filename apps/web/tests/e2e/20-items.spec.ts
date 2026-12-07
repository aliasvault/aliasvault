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
      await page.getByRole('button', { name: 'Identity', exact: true }).click();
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
});
