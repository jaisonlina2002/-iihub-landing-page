import { expect, test } from '@playwright/test';

/** Public pages: no credentials, no writes. */
test('public site and search answer', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.ok()).toBe(true);
  await expect(page.locator('body')).toBeVisible();

  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible();

  await page.goto('/search?q=ar');
  await expect(page.locator('body')).toBeVisible();
});

/**
 * Signed-in paths from Sprint 6: login, bell, notifications page, network,
 * search, settings. Credentials come from repository secrets, never this file.
 */
test('signed-in notification paths', async ({ page }) => {
  const email = process.env.SMOKE_EMAIL?.trim();
  const password = process.env.SMOKE_PASSWORD;
  test.skip(!email || !password, 'SMOKE_EMAIL and SMOKE_PASSWORD are required');

  await page.goto('/org/login');
  await page.getByPlaceholder('priya@acmeinnovations.in').fill(email!);
  await page.getByPlaceholder('Enter your password').fill(password!);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL(/\/feed/);

  await expect(page.getByRole('button', { name: 'Notifications' })).toBeVisible();

  for (const path of ['/notifications', '/network', '/search?q=ar', '/settings']) {
    const response = await page.goto(path);
    expect(response?.ok(), `${path} should answer`).toBe(true);
    await expect(page.locator('body')).toBeVisible();
  }
});
