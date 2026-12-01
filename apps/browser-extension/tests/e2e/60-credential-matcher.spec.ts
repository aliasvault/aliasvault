/**
 * Category 60: Credential Matcher Integration (Requires API + Authentication)
 *
 * These tests verify the CredentialMatcher Rust WASM integration works correctly.
 * The Rust core library is already unit tested natively; these tests verify the
 * integration in the browser extension context through the autofill popup UI.
 *
 * Test scenarios:
 * 1. No matches: URL that doesn't match any credentials
 * 2. One match: URL that matches exactly one credential
 * 3. Multiple matches: URL that matches multiple credentials (same root domain)
 */
import { test, expect, TestClient, openTestPage, waitForAutofillPopupCredentials } from '../fixtures';

test.describe.serial('60. Credential Matcher Integration', () => {
  let client: TestClient;

  test.afterAll(async () => {
    await client?.cleanup();
  });

  test('60.1 should login and create test credentials with different URLs', async ({ testUser, apiUrl }) => {
    client = await TestClient.create();
    await client.login(apiUrl, testUser.username, testUser.password);

    // Create credentials with specific URLs for testing
    // Credential 1: For example.com domain
    await client
      .goToVault()
      .then((c) => c.createCredentialWithUrl(
        'Example Site Login',
        'user@example.com',
        'ExamplePass123!',
        'https://example.com/login'
      ));

    // Credential 2: For test.example.com subdomain (same root domain)
    await client
      .goToVault()
      .then((c) => c.createCredentialWithUrl(
        'Example Subdomain Login',
        'admin@example.com',
        'SubdomainPass123!',
        'https://test.example.com/auth'
      ));

    // Credential 3: For another-example.com (different domain)
    await client
      .goToVault()
      .then((c) => c.createCredentialWithUrl(
        'Another Site Login',
        'user@another.com',
        'AnotherPass123!',
        'https://another-example.com/signin'
      ));

    // Verify all credentials were created
    await client.goToVault().then((c) => c.waitForVaultReady());
    await client.verifyCredentialExists('Example Site Login');
    await client.verifyCredentialExists('Example Subdomain Login');
    await client.verifyCredentialExists('Another Site Login');

    await client.screenshot('60.1-credentials-created.png');
  });

  test('60.2 should show no matches for unrelated domain', async () => {
    const testPage = await openTestPage(client.context, 'https://unrelated-domain.com/login');
    await testPage.locator('input#username').click();

    expect(await waitForAutofillPopupCredentials(testPage)).toEqual([]);

    await testPage.screenshot({ path: 'tests/screenshots/60.2-no-matches.png' });
    await testPage.close();
  });

  test('60.3 should show single matching credential on example.com', async () => {
    const testPage = await openTestPage(client.context, 'https://example.com/login');
    await testPage.locator('input#username').click();
    const credentials = await waitForAutofillPopupCredentials(testPage);

    // Should match the Example Site Login, but not the another-example.com credential (different domain)
    expect(credentials).toContain('Example Site Login');
    expect(credentials).not.toContain('Another Site Login');

    await testPage.screenshot({ path: 'tests/screenshots/60.3-example-com-match.png' });
    await testPage.close();
  });

  test('60.4 should show single matching credential on another-example.com', async () => {
    const testPage = await openTestPage(client.context, 'https://another-example.com/signin');
    await testPage.locator('input#username').click();
    const credentials = await waitForAutofillPopupCredentials(testPage);

    // Should match only Another Site Login
    expect(credentials).toContain('Another Site Login');
    expect(credentials).not.toContain('Example Site Login');
    expect(credentials).not.toContain('Example Subdomain Login');

    await testPage.screenshot({ path: 'tests/screenshots/60.4-another-example-match.png' });
    await testPage.close();
  });

  test('60.5 should show multiple matching credentials for subdomain', async () => {
    const testPage = await openTestPage(client.context, 'https://test.example.com/auth');
    await testPage.locator('input#username').click();
    const credentials = await waitForAutofillPopupCredentials(testPage);

    // Should match the Example Subdomain Login (exact subdomain match), but not the another-example.com credential
    expect(credentials).toContain('Example Subdomain Login');
    expect(credentials).not.toContain('Another Site Login');

    await testPage.screenshot({ path: 'tests/screenshots/60.5-subdomain-match.png' });
    await testPage.close();
  });
});
