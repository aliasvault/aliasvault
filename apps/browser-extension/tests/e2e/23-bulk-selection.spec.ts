/**
 * Category 23: Bulk item selection (Requires API + Authentication)
 *
 * Select several items in the vault list, move them into a folder and delete them in one go; move one item from its menu or by dragging it onto a folder.
 */

import { test, expect, TestClient, Timeouts } from '../fixtures';

test.describe('23. Bulk Selection', () => {
  let client: TestClient;

  test.afterAll(async () => {
    await client?.cleanup();
  });

  test('23.1 should move and delete several items at once', async ({ testUser, apiUrl }) => {
    const folderName = `Bulk folder ${Date.now()}`;
    client = await TestClient.create();
    const { popup } = client;

    const bar = popup.locator('#selection-action-bar');

    await test.step('log in and create three items', async () => {
      await client.login(apiUrl, testUser.username, testUser.password);
      await client.goToVault().then((c) => c.createCredential('Bulk one', 'one@example.com', 'Password1!'));
      await client.goToVault().then((c) => c.createCredential('Bulk two', 'two@example.com', 'Password2!'));
      await client.goToVault().then((c) => c.createCredential('Bulk keep', 'keep@example.com', 'Password3!'));
    });

    await test.step('create a folder', async () => {
      await client.goToVault();
      await popup.getByRole('button', { name: 'New Folder' }).click();
      await popup.locator('#folderName').fill(folderName);
      await popup.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(popup.locator('[role="listbox"] button', { hasText: folderName })).toBeVisible({ timeout: Timeouts.MEDIUM });
    });

    await test.step('select two items and move them into the folder', async () => {
      await client.itemCard('Bulk one').click({ modifiers: ['ControlOrMeta'] });
      await client.itemCard('Bulk two').click();
      await expect(bar).toContainText('2 selected');
      await popup.locator('#selection-move').click();
      await popup.getByRole('button', { name: folderName }).last().click();
      await expect(bar).toHaveCount(0, { timeout: Timeouts.MEDIUM });
      await expect(client.itemCard('Bulk one')).toHaveCount(0);
      await expect(client.itemCard('Bulk two')).toHaveCount(0);
      await expect(client.itemCard('Bulk keep')).toBeVisible();
      await client.pause();
    });

    await test.step('the folder holds both items', async () => {
      await popup.locator('[role="listbox"] button', { hasText: folderName }).click();
      await expect(popup).toHaveURL(/\/items\/folder\//);
      await expect(client.itemCard('Bulk one')).toBeVisible();
      await expect(client.itemCard('Bulk two')).toBeVisible();
      await expect(client.itemCard('Bulk keep')).toHaveCount(0);
    });

    await test.step('selection mode entered by Ctrl/Cmd+click closes when the last item is deselected', async () => {
      await client.itemCard('Bulk one').click({ modifiers: ['ControlOrMeta'] });
      await expect(bar).toContainText('1 selected');
      await client.itemCard('Bulk one').click({ modifiers: ['ControlOrMeta'] });
      await expect(bar).toHaveCount(0);
    });

    await test.step('select all in the folder and delete', async () => {
      await client.itemCard('Bulk one').click({ modifiers: ['ControlOrMeta'] });
      await bar.getByRole('button', { name: 'Select all' }).click();
      await expect(bar).toContainText('2 selected');
      await expect(bar.getByRole('button', { name: 'Select all' })).toBeDisabled();
      await popup.locator('#selection-delete').click();
      await expect(popup.getByText('Delete 2 items?')).toBeVisible();
      await popup.getByRole('button', { name: 'Delete', exact: true }).last().click();
      await expect(bar).toHaveCount(0, { timeout: Timeouts.MEDIUM });
      await expect(client.itemCard('Bulk one')).toHaveCount(0);
      await expect(client.itemCard('Bulk two')).toHaveCount(0);
      await client.pause();
    });

    await test.step('the deleted items are in Recently Deleted and the moves survive a sync', async () => {
      await client.waitForServerSync().then((c) => c.triggerSync()).then((c) => c.goToVault());
      await expect(client.itemCard('Bulk keep')).toBeVisible();
      await expect(client.itemCard('Bulk one')).toHaveCount(0);
      await popup.goto(`chrome-extension://${client.extensionId}/popup.html#/items/deleted`);
      await expect(popup.getByText('Bulk one')).toBeVisible({ timeout: Timeouts.MEDIUM });
      await expect(popup.getByText('Bulk two')).toBeVisible();
    });
  });

  test('23.2 should move one item into a folder from the item menu and by dragging it onto the folder', async ({ testUser, apiUrl }) => {
    const folderName = `Menu folder ${Date.now()}`;
    client = await TestClient.create();
    const { popup } = client;

    await test.step('log in, create two items and a folder', async () => {
      await client.login(apiUrl, testUser.username, testUser.password);
      await client.goToVault().then((c) => c.createCredential('Menu move', 'move@example.com', 'Password4!'));
      await client.goToVault().then((c) => c.createCredential('Drag move', 'drag@example.com', 'Password5!'));
      await client.goToVault();
      await popup.getByRole('button', { name: 'New Folder' }).click();
      await popup.locator('#folderName').fill(folderName);
      await popup.locator('#folderName').press('Enter');
      await expect(popup.locator('[role="listbox"] button', { hasText: folderName })).toBeVisible({ timeout: Timeouts.MEDIUM });
    });

    await test.step('move the item from its menu', async () => {
      await client.itemCard('Menu move').click({ button: 'right' });
      await popup.locator('#item-menu-move').click();
      await popup.getByRole('button', { name: folderName }).last().click();
      await expect(client.itemCard('Menu move')).toHaveCount(0, { timeout: Timeouts.MEDIUM });
    });

    await test.step('move the other item by dragging it onto the folder', async () => {
      await client.itemCard('Drag move').dragTo(popup.locator('[role="listbox"] button', { hasText: folderName }));
      await expect(client.itemCard('Drag move')).toHaveCount(0, { timeout: Timeouts.MEDIUM });
    });

    await test.step('the folder holds both items', async () => {
      await popup.locator('[role="listbox"] button', { hasText: folderName }).click();
      await expect(popup).toHaveURL(/\/items\/folder\//);
      await expect(client.itemCard('Menu move')).toBeVisible();
      await expect(client.itemCard('Drag move')).toBeVisible();
    });

    await test.step('"Select" in the item menu starts a selection', async () => {
      await client.itemCard('Menu move').click({ button: 'right' });
      await popup.locator('#item-menu-select').click();
      await expect(popup.locator('#selection-action-bar')).toContainText('1 selected');
      await client.itemCard('Menu move').click();
      await expect(popup.locator('#selection-action-bar')).toHaveCount(0);
    });

    await test.step('drag an item onto the root breadcrumb, which moves it out of the folder', async () => {
      const root = popup.locator('main button', { hasText: /^Items$/ }).first();
      await client.itemCard('Drag move').hover();
      await popup.mouse.down();
      await client.itemCard('Menu move').hover();
      await expect(root).toHaveClass(/outline-dashed/);
      await root.hover();
      await expect(root).toHaveClass(/ring-inset/);
      await popup.mouse.up();
      await expect(client.itemCard('Drag move')).toHaveCount(0, { timeout: Timeouts.MEDIUM });
      await root.click();
      await expect(client.itemCard('Drag move')).toBeVisible();
    });

    await test.step('rename and delete the folder from its menu', async () => {
      /**
       * The pill of a folder in the list.
       */
      const pill = (name: string): ReturnType<typeof popup.locator> => popup.locator('[role="listbox"] button[role="option"]', { hasText: name });
      await pill(folderName).click({ button: 'right' });
      await popup.locator('#folder-menu-edit').click();
      await popup.locator('#folderName').fill('Renamed folder');
      await popup.locator('#folderName').press('Enter');
      await expect(pill('Renamed folder')).toBeVisible({ timeout: Timeouts.MEDIUM });
      await pill('Renamed folder').click({ button: 'right' });
      await popup.locator('#folder-menu-delete').click();
      await popup.getByRole('button', { name: /delete folder/i }).first().click();
      await expect(pill('Renamed folder')).toHaveCount(0, { timeout: Timeouts.MEDIUM });
    });
  });
});
