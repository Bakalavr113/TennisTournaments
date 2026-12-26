import { defineConfig } from 'vitest/config'

// the club's time zone: a server runs in UTC, where 09:00 in Kyiv is shown as 06:00
process.env.TZ = 'Europe/Kyiv'

export default defineConfig({
	test: {
		include: ['src/**/*.{test,spec}.{ts,tsx}', 'supabase/tests/**/*.test.ts'],
		environment: 'jsdom',
		setupFiles: ['./src/test/setup.ts'],
		css: false,
	},
})
