import { defineConfig, devices } from '@playwright/test'

/**
 * Smoke E2E against the dev server (uses .env.development → dev Supabase).
 * `npm run test:e2e`; in CI the same with VITE_* from secrets.
 */
export default defineConfig({
	testDir: './e2e',
	timeout: 30_000,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: 'http://localhost:5173',
		trace: 'retain-on-failure',
		locale: 'uk-UA',
	},
	projects: [
		{ name: 'mobile', use: { ...devices['Pixel 7'] } },
		{ name: 'desktop', use: { ...devices['Desktop Chrome'] } },
	],
	webServer: {
		command: 'npm run dev -- --port 5173 --strictPort',
		url: 'http://localhost:5173',
		reuseExistingServer: !process.env.CI,
		timeout: 60_000,
	},
})
