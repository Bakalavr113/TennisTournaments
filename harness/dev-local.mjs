#!/usr/bin/env node
/** The app on the local backend, to click through by hand: admin@local.test, any password of 6+ characters. */
import { spawn } from 'node:child_process'

const api = 54330
const start = (cmd, args, env) =>
	spawn(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } })
const children = [
	start('node', ['--experimental-strip-types', '--no-warnings', 'e2e-local/backend.ts'], {
		LOCAL_BACKEND_PORT: String(api),
	}),
	start('npx', ['vite', '--port', '5180', '--strictPort'], {
		VITE_SUPABASE_URL: `http://127.0.0.1:${api}`,
		VITE_SUPABASE_PUBLISHABLE_KEY: 'local',
	}),
]
const stop = () => {
	for (const c of children) c.kill()
}
for (const c of children) c.on('exit', stop)
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
