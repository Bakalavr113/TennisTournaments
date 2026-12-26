import { test as base, expect, type Page } from '@playwright/test'
import uk from '../src/i18n/uk.json' with { type: 'json' }

/** any page of any test fails on a crash, a refused request, a raw i18n key or text off the screen */
const RAW_KEY = new RegExp(
	`(^|\\s)(${Object.keys(uk).join('|')})\\.[a-zA-Z]+(\\.[a-zA-Z]+)*($|\\s)`,
	'm',
)
const test = base.extend<{ watch: undefined }>({
	watch: [
		async ({ page }, use) => {
			const problems: string[] = []
			page.on('pageerror', (e) => problems.push(`crash: ${e.message}`))
			// a crashed page is caught by ErrorBoundary and only leaves a trace in the console
			page.on('console', (m) => {
				if (m.type() === 'error' && !/WebSocket|Failed to load resource/.test(m.text()))
					problems.push(`console: ${m.text().slice(0, 300)}`)
			})
			page.on('response', (r) => {
				if (r.status() >= 400 && r.url().startsWith(process.env.LOCAL_E2E_API as string))
					problems.push(`${r.status()} ${r.request().method()} ${r.url()}`)
			})
			await use(undefined)
			expect(problems).toEqual([])
			await looksRight(page)
		},
		{ auto: true },
	],
})

async function looksRight(page: Page) {
	expect(await page.locator('body').innerText(), 'untranslated key').not.toMatch(RAW_KEY)
	// text cut off by the edge of the screen; blocks that scroll by themselves (a bracket) are fine
	const cut = await page.evaluate(() => {
		const width = document.documentElement.clientWidth
		const scrolls = (el: Element | null): boolean =>
			!!el && (/auto|scroll/.test(getComputedStyle(el).overflowX) || scrolls(el.parentElement))
		return [...document.querySelectorAll('body *')]
			.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()))
			.filter((el) => el.getBoundingClientRect().right > width + 1 && !scrolls(el))
			.map((el) => el.textContent?.trim().slice(0, 60))
	})
	expect(cut, 'text runs off the screen').toEqual([])
}

async function newTournament(options: Record<string, unknown>) {
	const res = await fetch(`${process.env.LOCAL_E2E_API}/test/tournament`, {
		method: 'POST',
		body: JSON.stringify(options),
	})
	return ((await res.json()) as { id: string }).id
}

async function signIn(page: Page, who: string) {
	await page.goto('/login')
	await page.getByLabel('Email').fill(`${who}@local.test`)
	await page.getByLabel('Пароль').fill('local-password')
	await page.getByRole('button', { name: 'Увійти', exact: true }).click()
	await expect(page).not.toHaveURL(/login/)
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })
/** a match that waits for a result is a button with both names on it */
const openMatches = (page: Page) => page.getByRole('button', { name: /Гравець\d+.*Гравець\d+/s })

/** a one-set result for the first side of the first open match; returns the winner */
async function enterResult(page: Page, score = '64') {
	const match = openMatches(page).first()
	const winner = (await match.innerText()).match(/Гравець\d+/)?.[0] as string
	await match.click()
	const dialog = page.getByRole('dialog')
	await dialog.getByPlaceholder('6:4').fill(score)
	await expect(dialog.getByText('Переможець:')).toContainText(winner)
	await dialog.getByRole('button', { name: 'Зберегти' }).click()
	await expect(dialog).toBeHidden()
	return winner
}

test('admin draws a bracket and plays it to the podium', async ({ page }) => {
	const id = await newTournament({ title: 'Кубок сітки', players: 4 })
	await signIn(page, 'admin')
	await page.goto(`/tournaments/${id}`)
	await button(page, 'Сформувати сітку').click()
	await button(page, 'Розпочати турнір').click()
	await expect(openMatches(page)).toHaveCount(2)

	const winner = await enterResult(page)
	await expect(openMatches(page)).toHaveCount(1)
	await page.reload()
	// saved, not only drawn
	await expect(page.getByText('6:4').first()).toBeVisible()

	await enterResult(page)
	// only the final is left on this tab, and the first winner is in it
	await expect(openMatches(page)).toHaveCount(1)
	await expect(openMatches(page)).toContainText(winner)
	const champion = await enterResult(page)
	await tab(page, 'за 3 місце').click()
	await enterResult(page)
	await expect(page.getByText('Завершено').first()).toBeVisible()
	await expect(page.getByText(champion).first()).toBeVisible()
})

test('groups: the first bracket slot fills once a group is over', async ({ page }) => {
	const id = await newTournament({
		title: 'Кубок груп',
		players: 6,
		format: 'groups_knockout',
		starts_at: new Date(Date.now() + 86_400_000).toISOString(),
	})
	await signIn(page, 'admin')
	await page.goto(`/tournaments/${id}`)
	await button(page, 'Сформувати групи').click()
	await button(page, 'Розпочати турнір').click()
	await expect(page.getByText('Група 2').first()).toBeVisible()
	await expect(openMatches(page)).toHaveCount(6)
	for (let left = 5; left >= 0; left--) {
		await enterResult(page, left % 2 ? '60' : '63')
		// the bracket is made in the background; the admin stays with the other group matches
		if (left) await expect(openMatches(page)).toHaveCount(left)
	}
	await expect(tab(page, 'Групи')).toHaveAttribute('aria-selected', 'true')
	await tab(page, 'Сітка').click()
	await expect(openMatches(page).first()).toBeVisible()
	await expect(page.getByText(/місце з групи|Група \d · /)).toHaveCount(0)
})

test('a player registers, leaves, and cannot start the draw', async ({ page }) => {
	const id = await newTournament({ title: 'Кубок запису', players: 3 })
	await signIn(page, 'player9')
	await page.goto(`/tournaments/${id}`)
	await button(page, 'Зареєструватися').click()
	await expect(button(page, 'Скасувати реєстрацію')).toBeVisible()
	await page.reload()
	await button(page, 'Скасувати реєстрацію').click()
	await expect(button(page, 'Зареєструватися')).toBeVisible()
	await expect(button(page, 'Сформувати сітку')).toHaveCount(0)
})

test('a guest browses and is sent to log in for the rest', async ({ page }) => {
	const id = await newTournament({ title: 'Кубок гостя' })
	await page.goto('/')
	await expect(page.getByText('Кубок гостя').first()).toBeVisible()
	await page.goto(`/tournaments/${id}`)
	await expect(button(page, 'Увійдіть, щоб зареєструватися')).toBeVisible()
	await page.goto('/players')
	await expect(page).toHaveURL(/\/login$/)
})

const PAGES = [
	'/',
	'/archive',
	'/faq',
	'/contact',
	'/more',
	'/notifications',
	'/players',
	'/me',
	'/settings',
	'/admin',
]
test('every page opens', async ({ page }) => {
	await signIn(page, 'admin')
	for (const path of PAGES) {
		await page.goto(path)
		await expect(page.locator('main, section').first()).toBeVisible()
		await page.waitForLoadState('networkidle')
		await expect(page).toHaveURL(new RegExp(`${path}$`))
		await looksRight(page)
	}
})
