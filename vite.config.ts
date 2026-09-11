import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
	plugins: [
		react(),
		tailwindcss(),
		VitePWA({
			registerType: 'prompt',
			manifest: {
				name: 'Transcarpatia Tennis',
				short_name: 'Transcarpatia',
				description: 'Реєстрація та результати локальних тенісних турнірів',
				lang: 'uk',
				start_url: '/',
				display: 'standalone',
				background_color: '#0f1115',
				theme_color: '#0f1115',
				icons: [
					{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
					{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
					{
						src: '/icons/icon-512-maskable.png',
						sizes: '512x512',
						type: 'image/png',
						purpose: 'maskable',
					},
				],
			},
			workbox: {
				navigateFallback: '/index.html',
				// the PDF engine is ~1.8 MB and only admins ever export — keep it out of the
				// install-time precache and cache it the first time someone actually asks for it
				globIgnores: ['**/pdfmake-*.js', '**/vfs_fonts-*.js'],
				runtimeCaching: [
					{
						urlPattern: /\/assets\/(pdfmake|vfs_fonts)-[^/]+\.js$/,
						handler: 'CacheFirst',
						options: {
							cacheName: 'pdf-engine',
							expiration: { maxEntries: 4 },
						},
					},
					// API data is always fetched live; the cache is only a fallback when offline,
					// so results/registrations never show stale after an update
					{
						urlPattern: /^https:\/\/.*\.supabase\.co\/rest\/.*/,
						handler: 'NetworkFirst',
						options: {
							cacheName: 'supabase-rest',
							networkTimeoutSeconds: 5,
							expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 },
						},
					},
					// avatars change rarely — serve from cache, refresh in background
					{
						urlPattern: /^https:\/\/.*\.supabase\.co\/storage\/.*/,
						handler: 'StaleWhileRevalidate',
						options: {
							cacheName: 'supabase-storage',
							expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 7 },
						},
					},
				],
			},
		}),
	],
})
