/**
 * Category 20: Create Credential (Requires API + Authentication)
 *
 * These tests verify credential creation functionality after login.
 * They require an API server to be running at localhost:5100.
 */
import type { Locator } from '@playwright/test';

import { test, expect, TestClient } from '../fixtures';
import { ButtonSelectors } from '../fixtures/selectors';

test.describe.serial('20. Create Credential', () => {
  let client: TestClient;
  const testCredentialName = `Test Login ${Date.now()}`;

  test.afterAll(async () => {
    await client?.cleanup();
  });

  test('20.1 should login and show vault content', async ({ testUser, apiUrl }) => {
    client = await TestClient.create();
    await client.login(apiUrl, testUser.username, testUser.password);

    const rootContent = await client.popup.locator('#root').textContent();
    expect(rootContent).toBeTruthy();
    expect(rootContent!.length).toBeGreaterThan(0);

    await client.screenshot('20.1-vault-content.png');
  });

  test('20.2 should create a new credential', async () => {
    await client
      .goToVault()
      .then((c) => c.createCredential(testCredentialName, 'testuser@example.com', 'TestPassword123!'))
      .then((c) => c.screenshot('20.2-credential-saved.png'));
  });

  test('20.3 should show the created credential in the vault list', async () => {
    await client
      .goToVault()
      .then((c) => c.waitForVaultReady())
      .then((c) => c.verifyCredentialExists(testCredentialName))
      .then((c) => c.screenshot('20.3-credential-in-list.png'));
  });

  test('20.4 should add, clear and remove website URLs', async () => {
    const { popup } = client;
    const urlRows = popup.locator('input[id^="login.url-"]');
    const removeButtons = urlRows.locator('xpath=following-sibling::button');

    await client.goToVault().then((c) => c.clickCredential(testCredentialName)).then((c) => c.openEditForm());
    await expect(urlRows).toHaveCount(1);

    await test.step('add a second URL; the new row gets the focus', async () => {
      await urlRows.nth(0).fill('https://one.example');
      await popup.locator('[id="add-login.url"]').click();
      await expect(urlRows.nth(1)).toBeFocused();
      await popup.keyboard.type('https://two.example');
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
      await popup.locator('[id="add-login.url"]').click();
      await expect(urlRows.nth(0)).toBeFocused();
      await urlRows.nth(0).fill('https://two.example');
    });

    await test.step('the saved item holds the remaining URL', async () => {
      await popup.locator(ButtonSelectors.SAVE).click();
      await expect(popup.getByText('https://two.example')).toBeVisible();
      await expect(popup.getByText('https://one.example')).toHaveCount(0);
    });
  });

  test('20.5 should group custom fields under sections and duplicate a section', async () => {
    const { popup } = client;
    const bankSectionDetails = popup.getByRole('heading', { name: 'Bank details', exact: true }).locator('..');

    /**
     * The title of a section card on the edit form, which is also its drag handle.
     */
    const sectionTitle = (name: string): Locator => popup.locator('[data-section-id]').filter({ hasText: new RegExp(`^${name.replace(/[()]/g, '\\$&')}$`) });

    /**
     * The card of a section on the edit form.
     */
    const sectionCard = (name: string): Locator => popup.locator('[data-drag-block]').filter({ has: sectionTitle(name) });

    /**
     * Name the new field in the open dialog and confirm.
     */
    const nameField = async (name: string): Promise<void> => {
      await popup.keyboard.type(name);
      await popup.getByRole('button', { name: 'Add', exact: true }).click();
    };

    /**
     * Add a section at the end with "Custom Fields" in the "+" menu of the form.
     */
    const addSection = async (): Promise<void> => {
      await popup.locator('#add-field-menu').click();
      await popup.locator('#add-field-menu ~ div').getByRole('button', { name: 'Custom Fields', exact: true }).click();
    };

    /**
     * Add a field to a section: with the "Add Custom Field" button of an empty section, else with the "+" in its title.
     */
    const addField = async (section: string, name: string): Promise<void> => {
      await sectionCard(section).getByRole('button', { name: /^Add (Custom )?Field$/ }).click();
      await nameField(name);
    };

    /**
     * Pick an entry in the "more" menu in the title of a section.
     */
    const sectionMenu = async (section: string, entry: string): Promise<void> => {
      await sectionCard(section).locator('h2').getByTitle('More options').click();
      await popup.getByRole('menuitem', { name: entry, exact: true }).click();
    };

    /**
     * Rename a section with "Edit" in its "more" menu.
     */
    const renameSection = async (from: string, to: string): Promise<void> => {
      await sectionMenu(from, 'Edit');
      await popup.keyboard.press('ControlOrMeta+a');
      await popup.keyboard.type(to);
      await popup.keyboard.press('Enter');
      await expect(sectionTitle(to)).toBeVisible();
    };

    /**
     * Drag a field label or section title to a point given by a target's box, measured once the drag has started.
     */
    const drag = async (handle: Locator, target: Locator, at: (box: { x: number; y: number; width: number; height: number }) => { x: number; y: number }): Promise<void> => {
      const from = (await handle.boundingBox())!;
      await popup.mouse.move(from.x + 20, from.y + from.height / 2);
      await popup.mouse.down();
      await popup.mouse.move(from.x + 20, from.y + from.height / 2 + 12, { steps: 3 });
      const point = at((await target.boundingBox())!);
      await popup.mouse.move(point.x, point.y, { steps: 10 });
      await popup.mouse.up();
    };

    await client.goToVault().then((c) => c.clickCredential(testCredentialName)).then((c) => c.openEditForm());

    await test.step('add a first section, fill it and add a second one', async () => {
      // "Custom Fields" in the "+" menu of the form adds a first section, empty: its "+" is a full-width button in the card.
      await addSection();
      await expect(sectionCard('Custom Fields').getByTitle('Add Field')).toHaveCount(0);
      await addField('Custom Fields', 'Account number');
      await expect(sectionCard('Custom Fields').getByLabel('Account number')).toBeVisible();
      await expect(sectionCard('Custom Fields').getByRole('button', { name: 'Add Custom Field', exact: true })).toHaveCount(0);
      await popup.getByLabel('Account number').fill('12345');

      // A further section comes from the same menu, and is only added once named: Add stays off without a name, Cancel adds nothing.
      await addSection();
      await expect(popup.locator('input:focus')).toHaveValue('');
      await expect(popup.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
      await popup.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(popup.locator('[data-section-id]')).toHaveCount(1);
      await addSection();
      await popup.keyboard.type('Bank details');
      await popup.keyboard.press('Enter');
      await expect(sectionTitle('Bank details')).toBeVisible();
      await addField('Bank details', 'IBAN');
      await popup.getByLabel('IBAN').fill('NL00BANK0123456789');
    });

    await test.step('the details page shows the section with only its own field', async () => {
      await popup.locator(ButtonSelectors.SAVE).click();
      await expect(bankSectionDetails).toContainText('IBAN');
      await expect(bankSectionDetails).not.toContainText('Account number');
      await expect(popup.getByLabel('Account number')).toHaveValue('12345');
    });

    await test.step('a field dragged into another section joins it', async () => {
      // Tall enough that the drop spot is not near the bottom edge, where dnd-kit scrolls the page under the pointer.
      await popup.setViewportSize({ width: 1280, height: 1200 });
      await client.openEditForm();
      await expect(sectionTitle('Bank details')).toBeVisible();
      // Dropped just below the middle of the section title, so it becomes the first field of the section.
      await drag(popup.locator('[aria-roledescription="draggable"]', { hasText: 'Account number' }), sectionTitle('Bank details'), box => ({ x: box.x + 20, y: box.y + box.height / 2 + 4 }));
      await expect(sectionCard('Bank details').getByLabel('Account number')).toHaveValue('12345');
      // dnd-kit swallows clicks for 50 ms after a drop.
      await popup.waitForTimeout(100);
      await popup.locator(ButtonSelectors.SAVE).click();
      await expect(bankSectionDetails).toContainText('Account number');
      await expect(bankSectionDetails).toContainText('IBAN');
    });

    await test.step('the section left empty by the move was kept on save, and is deleted without asking', async () => {
      await client.openEditForm();
      await expect(sectionTitle('Bank details')).toBeVisible();
      await expect(sectionTitle('Custom Fields')).toBeVisible();
      await sectionMenu('Custom Fields', 'Delete');
      await expect(sectionTitle('Custom Fields')).toHaveCount(0);
    });

    await test.step('a section dragged above another one takes its fields along', async () => {
      await addSection();
      await nameField('Others');
      await renameSection('Others', 'Other');
      await addField('Other', 'PIN');
      await addField('Other', 'PUK');
      await expect(sectionCard('Other').getByLabel('PUK')).toBeVisible();
      await popup.getByLabel('PIN').fill('0000');

      await drag(sectionTitle('Other'), sectionTitle('Bank details'), box => ({ x: box.x + 20, y: box.y - 10 }));
      await expect(popup.getByLabel('PIN')).toHaveValue('0000');
      await expect.poll(async () => (await popup.getByLabel('PIN').boundingBox())!.y < (await sectionTitle('Bank details').boundingBox())!.y).toBe(true);

      // dnd-kit swallows clicks for 50 ms after a drop.
      await popup.waitForTimeout(100);
      await popup.locator(ButtonSelectors.SAVE).click();
      const otherSectionDetails = popup.getByRole('heading', { name: 'Other', exact: true }).locator('..');
      await expect(otherSectionDetails).toContainText('PIN');
      await expect(otherSectionDetails).not.toContainText('IBAN');
      expect((await otherSectionDetails.boundingBox())!.y).toBeLessThan((await bankSectionDetails.boundingBox())!.y);
    });

    await test.step('deleting a section with fields asks first, then deletes its fields too', async () => {
      await client.openEditForm();
      await sectionMenu('Bank details', 'Delete');
      // The confirm dialog: the innermost element that holds both its title and its buttons.
      const dialog = popup.locator('div').filter({ hasText: 'Delete section "Bank details"?' }).filter({ has: popup.getByRole('button', { name: 'Cancel' }) }).last();
      await expect(dialog).toContainText('All fields in this section will also be deleted.');
      await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
      await expect(sectionTitle('Bank details')).toHaveCount(0);
      await expect(popup.getByLabel('IBAN')).toHaveCount(0);
      await expect(popup.getByLabel('Account number')).toHaveCount(0);
      await expect(popup.getByLabel('PIN')).toHaveValue('0000');
      await popup.locator(ButtonSelectors.SAVE).click();
      await expect(popup.getByRole('heading', { name: 'Other', exact: true })).toBeVisible();
      await expect(popup.getByText('IBAN', { exact: true })).toHaveCount(0);
    });

    await test.step('duplicating a section adds its fields without their values right after it', async () => {
      await client.openEditForm();
      // The copy is only added once named; the name dialog starts on the name of the section it copies, selected.
      await sectionMenu('Other', 'Duplicate');
      await expect(popup.locator('input:focus')).toHaveValue('Other');
      await popup.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(popup.locator('[data-section-id]')).toHaveCount(1);
      await sectionMenu('Other', 'Duplicate');
      await popup.keyboard.type('SIM 2');
      await popup.keyboard.press('Enter');
      await expect(sectionTitle('SIM 2')).toBeVisible();
      await expect(sectionCard('SIM 2').getByLabel('PIN')).toHaveValue('');
      await expect(sectionCard('SIM 2').getByLabel('PUK')).toBeVisible();
      await expect(sectionCard('Other').getByLabel('PIN')).toHaveValue('0000');
      expect((await sectionTitle('Other').boundingBox())!.y).toBeLessThan((await sectionTitle('SIM 2').boundingBox())!.y);
      // A field is deleted from its own "more" menu.
      await sectionCard('SIM 2').locator('[data-drag-block]').filter({ hasText: 'PUK' }).getByTitle('More options').click();
      await popup.getByRole('menuitem', { name: 'Delete', exact: true }).click();
      await expect(sectionCard('SIM 2').getByLabel('PUK')).toHaveCount(0);
      await expect(sectionCard('Other').getByLabel('PUK')).toBeVisible();
      await sectionCard('SIM 2').getByLabel('PIN').fill('1111');
      await popup.locator(ButtonSelectors.SAVE).click();
      await expect(popup.getByRole('heading', { name: 'SIM 2', exact: true }).locator('..')).toContainText('PIN');
    });

    await test.step('the "more" menu moves a field a step, into the section above at its edge', async () => {
      await client.openEditForm();
      await sectionCard('SIM 2').locator('[data-drag-block]').filter({ hasText: 'PIN' }).getByTitle('More options').click();
      await popup.getByRole('menuitem', { name: 'Move Up', exact: true }).click();
      await expect(sectionCard('Other').getByLabel('PIN')).toHaveCount(2);
      await expect(sectionCard('SIM 2').getByRole('button', { name: 'Add Custom Field', exact: true })).toBeVisible();
    });
  });
});
