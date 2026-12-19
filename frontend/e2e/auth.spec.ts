import { expect, test } from '@playwright/test';

const DOCTOR_EMAIL = 'doctor@democlinic.local';
const ASSISTANT_EMAIL = 'assistant@democlinic.local';
const PASSWORD = 'MediWay#Dev1';

test.describe('Authentication & clinical authorization', () => {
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

  test('doctor: clinical nav + Users (assistants), admin routes blocked, tenant-scoped patients', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(DOCTOR_EMAIL);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/');

    await expect(page.getByRole('link', { name: 'Patients' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Users' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Tenants' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Audit logs' })).toHaveCount(0);

    await page.goto('/tenants');
    await page.waitForURL('**/');
    await page.goto('/audit-logs');
    await page.waitForURL('**/');

    await page.getByRole('link', { name: 'Patients' }).click();
    await expect(page.getByRole('heading', { name: 'Patients' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Demo, Alice' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Bob, Second' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Delete' }).first()).toBeVisible();
  });

  test('assistant: clinical access without deletes or user management', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(ASSISTANT_EMAIL);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/');

    await expect(page.getByRole('link', { name: 'Patients' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Appointments' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Users' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Tenants' })).toHaveCount(0);

    await page.goto('/users');
    await page.waitForURL('**/');

    await page.getByRole('link', { name: 'Patients' }).click();
    await expect(page.getByRole('heading', { name: 'Patients' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Demo, Alice' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  });
});
