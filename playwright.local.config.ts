import { defineConfig, devices } from '@playwright/test'

/**
 * Browser checks on the local backend (e2e-local/backend.ts): no keys, no network, no dev data.
 * `npm run verify:ui`. Ports differ per run, so a run by hand does not meet the one in the Stop hook.
 */
process.env.LOCAL_E2E_PORT ??= String(20_000 + (process.pid % 20_000))
const web = Number(process.env.LOCAL_E2E_PORT)
const api = web + 20_000
process.env.LOCAL_E2E_API = `http://127.0.0.1:${api}`

export default defineConfig({
	testDir: './e2e-local',
	outputDir: './test-results/local',
	timeout: 30_000,
	fullyParallel: true,
	workers: 3,
	reporter: 'line',
	use: {
		baseURL: `http://127.0.0.1:${web}`,
		screenshot: 'only-on-failure',
		locale: 'uk-UA',
		timezoneId: 'Europe/Kyiv',
		serviceWorkers: 'block',
	},
	projects: [
		{ name: 'mobile', use: { ...devices['Pixel 7'] } },
		{ name: 'desktop', use: { ...devices['Desktop Chrome'] } },
	],
	webServer: [
		{
			command: 'node --experimental-strip-types --no-warnings e2e-local/backend.ts',
			url: `http://127.0.0.1:${api}/health`,
			env: { LOCAL_BACKEND_PORT: String(api) },
			stderr: 'pipe',
		},
		{
			command: `npx vite --port ${web} --strictPort --host 127.0.0.1`,
			url: `http://127.0.0.1:${web}`,
			env: {
				VITE_SUPABASE_URL: `http://127.0.0.1:${api}`,
				VITE_SUPABASE_PUBLISHABLE_KEY: 'local',
			},
		},
	],
})
