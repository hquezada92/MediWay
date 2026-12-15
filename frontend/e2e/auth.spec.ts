import { expect, test } from '@playwright/test';

const DOCTOR_EMAIL = 'doctor@democlinic.local';
const PASSWORD = 'MediWay#Dev1';

test.describe('Authentication & authorization', () => {
  test('unauthenticated /patients redirects to /login', async ({ page }) => {
    await page.goto('/patients');
    await page.waitForURL('**/login');
    await expect(page.getByRole('heading', { name: 'MediWay' })).toBeVisible();
  });

  test('invalid credentials show an error', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(DOCTOR_EMAIL);
    await page.getByLabel('Password').fill('wrong-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('p.error')).toBeVisible();
  });

  test('doctor: role-conditional nav, /tenants blocked, tenant-scoped patients', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(DOCTOR_EMAIL);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/');

    // Role-conditional nav: Tenants/Users only for admins.
    await expect(page.getByRole('link', { name: 'Patients' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Tenants' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Users' })).toHaveCount(0);

    // /tenants is role-guarded: a Doctor is redirected home.
    await page.goto('/tenants');
    await page.waitForURL('**/');

    // Patients list only shows the doctor's own tenant data (Alice Demo, not Bob Second).
    await page.getByRole('link', { name: 'Patients' }).click();
    await expect(page.getByRole('heading', { name: 'Patients' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Demo, Alice' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Bob, Second' })).toHaveCount(0);
  });
});
