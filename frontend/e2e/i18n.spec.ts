import { expect, test } from '@playwright/test';

const DOCTOR_EMAIL = 'doctor@democlinic.local';
const PASSWORD = 'MediWay#Dev1';

test.describe('Language switching (EN / ES)', () => {
  test('switches between English and Spanish at runtime and persists across reload', async ({ page }) => {
    await page.goto('/login');

    // Switch to Spanish on Login screen
    await page.getByRole('button', { name: 'ES', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');

    // Sign in using Spanish labels
    await page.getByLabel('Correo electrónico').fill(DOCTOR_EMAIL);
    await page.getByLabel('Contraseña').fill(PASSWORD);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await page.waitForURL('**/');

    // Verify Spanish navigation, Home, and Calendar
    await expect(page.getByRole('link', { name: 'Pacientes', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Citas', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hoy', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cerrar sesión', exact: true })).toBeVisible();

    // Persistence across reload
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.getByRole('link', { name: 'Pacientes', exact: true })).toBeVisible();

    // Navigate to Patients and verify Spanish heading and search
    await page.getByRole('link', { name: 'Pacientes', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Pacientes' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Nuevo paciente' })).toBeVisible();

    // Switch back to English in sidebar without reload
    await page.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { name: 'Patients' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'New patient' })).toBeVisible();
  });
});
