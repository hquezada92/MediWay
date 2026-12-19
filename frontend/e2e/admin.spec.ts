import { expect, test } from '@playwright/test';

const PASSWORD = 'MediWay#Dev1';

test.describe('Admin modules & PHI separation', () => {
  test('app admin: Tenants, Users, Templates, Audit logs allowed; clinical PHI routes blocked', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('admin@mediway.local');
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/');

    await expect(page.getByRole('link', { name: 'Tenants' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Users' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Audit logs' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Patients' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Appointments' })).toHaveCount(0);

    await page.goto('/patients');
    await page.waitForURL('**/');

    await page.getByRole('link', { name: 'Tenants' }).click();
    await expect(page.getByRole('heading', { name: 'Tenants' })).toBeVisible();
    await expect(page.getByText('Demo Clinic')).toBeVisible();

    await page.getByRole('link', { name: 'Audit logs' }).click();
    await expect(page.getByRole('heading', { name: 'Audit logs' })).toBeVisible();
  });

  test('tenant admin: Users + Audit logs allowed; Tenants and clinical PHI routes blocked', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('admin@democlinic.local');
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/');

    await expect(page.getByRole('link', { name: 'Users' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Audit logs' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Tenants' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Patients' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Appointments' })).toHaveCount(0);

    await page.goto('/tenants');
    await page.waitForURL('**/');
    await page.goto('/patients');
    await page.waitForURL('**/');

    await page.getByRole('link', { name: 'Users' }).click();
    await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible();

    await page.getByRole('link', { name: 'Audit logs' }).click();
    await expect(page.getByRole('heading', { name: 'Audit logs' })).toBeVisible();
  });
});
