import { expect, test } from '@playwright/test';
import { signInWithApi, signOut, useEnglish } from './helpers';

// A breeder adds a clutch, logs one feeding for all of it, and hands one hatchling's passport to a
// buyer, who accepts it with the log and breeder credit intact.
test('a clutch passport passes from the breeder to the buyer', async ({ page, request }) => {
  await useEnglish(page);
  await signInWithApi(page, request, 'apex_exotics');

  await page.goto('/passports/clutch');
  await page.getByLabel('How many hatched').fill('3');
  const prefix = `E2E${Date.now() % 100000}`;
  await page.getByLabel('Name prefix').fill(prefix);
  await page.getByLabel(/^Species/).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Create 3 passports' }).click();
  await expect(page).toHaveURL(/\/passports$/);

  await page.getByLabel('Find an animal').fill(prefix);
  await page.getByRole('button', { name: 'Select all shown' }).click();
  await page.getByRole('textbox', { name: 'Food' }).fill('Frozen pinky mouse');
  await page.getByRole('button', { name: 'Add to log' }).click();
  await expect(page.getByText('Logged for 3 animals.')).toBeVisible();

  await page.getByRole('link', { name: `${prefix}-1` }).click();
  await expect(page.getByText('Frozen pinky mouse')).toBeVisible();
  await page.getByRole('button', { name: 'Make a hand-over link' }).click();
  const link = await page.getByRole('textbox', { name: 'Hand over to the buyer' }).inputValue();
  const passportPath = new URL(page.url()).pathname;

  await signOut(page);
  await signInWithApi(page, request, 'buyer_hsu');
  await page.goto(new URL(link).pathname);
  await page.getByRole('button', { name: 'Accept passport' }).click();
  await page.getByRole('link', { name: 'Open the passport' }).click();
  await expect(page).toHaveURL(passportPath);
  await expect(page.getByText('2 keepers so far')).toBeVisible();
  await expect(page.getByRole('link', { name: '@apex_exotics' })).toBeVisible();
  await expect(page.getByText('Breeder', { exact: true })).toBeVisible();
});
