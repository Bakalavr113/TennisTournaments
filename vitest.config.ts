import { defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		include: ['src/**/*.{test,spec}.{ts,tsx}', 'supabase/tests/**/*.test.ts'],
		environment: 'jsdom',
		setupFiles: ['./src/test/setup.ts'],
		css: false,
	},
})
