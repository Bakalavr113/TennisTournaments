import { expect, test } from '@playwright/test'

/** Guest path: no login needed, exercises routing, data loading and the new 404 page. */
test.describe('guest smoke', () => {
	test('tournaments list loads and opens a tournament', async ({ page }) => {
		await page.goto('/')
		await expect(page.getByRole('heading', { level: 2, name: 'Активні турніри' })).toBeVisible()
		// at least one card links to a tournament (dev DB has data); skip gracefully if empty
		const card = page.locator('a[href^="/tournaments/"]').first()
		// data comes from Supabase — give it a moment; skip (not fail) on an empty database
		await card.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {})
		if ((await card.count()) === 0) test.skip(true, 'no tournaments in this DB')
		await card.click()
		await expect(page).toHaveURL(/\/tournaments\/[0-9a-f-]{36}/)
		// tournament header renders (title + status chips)
		await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible()
		await expect(page.getByText(/Реєстрація|Триває|Завершено|Чернетка/).first()).toBeVisible()
	})

	test('unknown url shows the 404 page with a way home', async ({ page }) => {
		await page.goto('/this-page-does-not-exist')
		await expect(page.getByText('Сторінку не знайдено')).toBeVisible()
		await page.getByRole('button', { name: 'На головну' }).click()
		await expect(page).toHaveURL(/\/$/)
	})

	test('login page: email form by default, phone OTP behind a tab', async ({ page }) => {
		await page.goto('/')
		await page.goto('/login')
		await expect(page.getByRole('button', { name: 'Увійти', exact: true })).toBeVisible()
		await expect(page.getByRole('button', { name: /Google/ })).toBeVisible()
		await page.getByRole('button', { name: 'Телефон' }).click()
		await expect(page.getByRole('button', { name: 'Надіслати код' })).toBeVisible()
		await expect(page.getByRole('button', { name: /Назад/ })).toBeVisible()
		await page.getByRole('button', { name: /Назад/ }).click()
		await expect(page).toHaveURL(/\/$/)
	})

	test('members-only route redirects guests to login', async ({ page }) => {
		await page.goto('/players')
		await expect(page).toHaveURL(/\/login$/)
	})
})
