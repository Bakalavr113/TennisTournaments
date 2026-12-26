#!/usr/bin/env node
/**
 * What the harness did in daily sessions: `npm run harness:report [days]`, 30 by default.
 * A rule that stopped nothing in a month is a candidate for removal.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(import.meta.dirname, '..', '.harness', 'sessions')
const days = Number(process.argv[2] ?? 30)
const since = new Date(Date.now() - days * 86_400_000).toISOString()

export function report(sessions) {
	if (sessions.length === 0) return 'No sessions yet: a file appears after the first answer in this project.'
	const lines = ['date        min  prompts  red  gave up  stopped  output tokens  models']
	const reasons = {}
	for (const s of sessions) {
		const stops = Object.entries(s.guard)
		for (const [full, n] of stops) {
			const why = full.replace(/: \S+ (is (already|part))/, ': a file that $1')
			reasons[why] = (reasons[why] ?? 0) + n
		}
		const cells = [
			s.started.slice(0, 10),
			String(Math.round((Date.parse(s.ended) - Date.parse(s.started)) / 60_000)).padStart(4),
			String(s.prompts).padStart(8),
			String(s.red).padStart(4),
			String(s.gaveUp).padStart(8),
			String(stops.reduce((a, [, n]) => a + n, 0)).padStart(8),
			String(Object.values(s.models).reduce((a, m) => a + m.output, 0)).padStart(14),
			` ${Object.keys(s.models).filter((m) => m.startsWith('claude')).join(', ')}`,
		]
		lines.push(cells.join(' '))
	}
	const top = Object.entries(reasons).sort((a, b) => b[1] - a[1])
	lines.push('', 'What the guard stopped:', ...(top.length ? top.map(([why, n]) => `${String(n).padStart(4)}  ${why}`) : ['   nothing']))
	return lines.join('\n')
}

if (import.meta.filename === process.argv[1]) {
	const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : []
	const sessions = files
		.map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
		.filter((s) => s.started && s.ended >= since)
		.sort((a, b) => a.started.localeCompare(b.started))
	console.log(report(sessions))
}
