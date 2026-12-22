import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Page object for the web app: the user-level flows tests are written in.
 */
export class WebApp {
  /**
   * Wrap a page that runs the web app.
   */
  public constructor(public readonly page: Page) {}

  /**
   * Open the start page as a logged-out visitor.
   */
  public async openStart(): Promise<void> {
    await this.page.goto('/');
    await expect(this.page).toHaveURL(/\/user\/start$/);
  }

  /**
   * Log out via the account popover and wait for the start page.
   */
  public async logout(): Promise<void> {
    await this.page.locator('#userMenuButton').click();
    await this.page.locator('#userMenuLogoutButton').click();
    await this.page.locator('#confirmButton').click();
    await expect(this.page).toHaveURL(/\/user\/start$/);
  }

  /**
   * Log in from the start page and wait for the vault, finishing the tutorial an empty new vault opens with.
   */
  public async login(username: string, password: string): Promise<void> {
    await this.openStart();
    await this.page.getByRole('link', { name: 'Log in with existing account' }).click();
    await expect(this.page).toHaveURL(/\/user\/login$/);

    await this.submitLogin(username, password);

    /*
     * An empty vault without the tutorial done opens on /welcome, any other vault on /items, so wait until the page is
     * done loading before looking at the URL.
     */
    await expect(async () => {
      expect(this.page.url()).toMatch(/\/(items|welcome)$/);
      await expect(this.page.locator('.aliasvault-spinner-inline')).toHaveCount(0, { timeout: 0 });
    }).toPass();
    if (this.page.url().endsWith('/welcome')) {
      await this.finishTutorial();
    }
    await this.expectVaultOpen(username);
  }

  /**
   * Click through the welcome tutorial; it marks the tutorial as done and continues to the items page.
   */
  public async finishTutorial(): Promise<void> {
    await expect(this.page).toHaveURL(/\/welcome$/);
    await this.page.getByRole('button', { name: 'Continue' }).click();
    await this.page.getByRole('button', { name: 'Continue' }).click();
    await this.page.getByRole('button', { name: 'Get Started' }).click();
  }

  /**
   * Fill in and submit the login form on the current page, without waiting for the result.
   */
  public async submitLogin(username: string, password: string): Promise<void> {
    await this.page.locator('#email').fill(username);
    await this.page.locator('#password').fill(password);
    await this.page.locator('#login-button').click();
  }

  /**
   * Wait until the vault is unlocked and the items page shows for the given user.
   */
  public async expectVaultOpen(username: string): Promise<void> {
    await expect(this.page).toHaveURL(/\/items$/);
    await expect(this.page.locator('#userMenu').getByText(username, { exact: true })).toBeAttached();
  }

  /**
   * Stop here and open the Playwright Inspector to look at the page, only in a `npm run test:e2e:p` run; a no-op otherwise.
   */
  public async pause(): Promise<void> {
    if (!process.env.E2E_PAUSE) {
      return;
    }
    test.info().setTimeout(0);
    await this.page.pause();
  }

  /**
   * Create a login item with only a name via the top bar quick create, and wait for its view page.
   */
  public async createItem(name: string): Promise<void> {
    await this.createLogin(name);
  }

  /**
   * Create a login item via the top bar quick create, fill in the given login fields, and wait for its view page.
   */
  public async createLogin(name: string, fields: { url?: string; username?: string; password?: string } = {}): Promise<void> {
    await this.page.locator('#topBarQuickCreateButton').click();
    await expect(this.page.locator('#serviceName')).toBeFocused();
    await this.page.locator('#serviceName').fill(name);
    await this.page.locator('#quickIdentitySubmit').click();
    await expect(this.page.locator('#service-name')).toHaveValue(name);
    await expect(this.page.locator('#service-name')).toBeFocused();
    if (fields.url) {
      await this.page.locator('#service-url-0').fill(fields.url);
    }
    if (fields.username !== undefined) {
      await this.page.locator('#username').fill(fields.username);
    }
    if (fields.password !== undefined) {
      await this.page.locator('#password').fill(fields.password);
    }
    await this.saveItemButton().click();
    await expect(this.page.getByText('Item created successfully')).toBeVisible();
    await this.expectItemView(name);
  }

  /**
   * Switch the open new-login form from the username to the email field.
   */
  public async switchLoginToEmail(): Promise<void> {
    await this.page.locator('#login-identifier-email').click();
  }

  /**
   * Add the login's missing username or email field from the login section's "+" menu.
   */
  public async addLoginField(field: 'username' | 'email'): Promise<void> {
    await this.page.locator('#add-field-menu-Login').click();
    await this.page.locator(`#add-field-login-${field}`).click();
  }

  /**
   * Open the vault list via the top menu; a full page load (goto, reload) would lock the vault.
   */
  public async openVault(): Promise<void> {
    await this.page.getByRole('link', { name: 'Vault', exact: true }).click();
    await expect(this.page).toHaveURL(/\/items(\?.*)?$/);
  }

  /**
   * Open a settings page via the account popover and the settings overview, by the name of its row.
   */
  public async openSettingsPage(name: string): Promise<void> {
    await this.page.locator('#userMenuButton').click();
    await this.page.locator('#userMenu').getByRole('link', { name: 'Settings', exact: true }).click();
    await expect(this.page).toHaveURL(/\/settings$/);
    await this.page.getByRole('main').getByRole('link', { name }).click();
  }

  /**
   * Open the settings overview via the account popover.
   */
  public async openSettings(): Promise<void> {
    await this.page.locator('#userMenuButton').click();
    await this.page.locator('#userMenu').getByRole('link', { name: 'Settings', exact: true }).click();
    await expect(this.page).toHaveURL(/\/settings$/);
  }

  /**
   * Open a folder of the vault's top level by its name.
   */
  public async openFolder(name: string): Promise<void> {
    await this.openVault();
    // Coming from a folder page, its title (a button with the folder's name) shows until the vault list is rendered.
    await expect(this.page.getByRole('heading', { level: 1, name: /^Vault/ })).toBeVisible();
    await this.page.getByRole('button', { name }).first().click();
    await expect(this.page).toHaveURL(/\/items\/folder\//);
  }

  /**
   * Wait until the view page of the item with the given name shows.
   */
  public async expectItemView(name: string): Promise<void> {
    await expect(this.page).toHaveURL(ITEM_VIEW_URL);
    await expect(this.page.getByRole('heading', { name, exact: true })).toBeVisible();
  }

  /**
   * The Save Item button of the add/edit page.
   */
  public saveItemButton(): Locator {
    return this.page.getByRole('button', { name: 'Save Item' }).first();
  }
}

/**
 * The view page of an item: /items/{manifestId}/{id}.
 */
export const ITEM_VIEW_URL = /\/items\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/;
