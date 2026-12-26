/**
 * Does a live database match the migrations? It does not connect anywhere: run
 * supabase/tests/fingerprint.sql in the SQL Editor, save the answer, then
 *   npm run db:compare -- answer.json     (a JSON object, or the rows as the editor exports them)
 */
import { readFileSync } from 'node:fs'
import { freshDatabase } from '../supabase/tests/db.ts'

type Fingerprint = Record<string, string>

export function difference(expected: Fingerprint, live: Fingerprint) {
	const lines = []
	for (const what of [...new Set([...Object.keys(expected), ...Object.keys(live)])].sort()) {
		if (expected[what] === live[what]) continue
		if (!(what in live)) lines.push(`missing in the live database: ${what}`)
		else if (!(what in expected)) lines.push(`only in the live database: ${what}`)
		else lines.push(`differs: ${what}\n  migrations: ${expected[what]}\n  live:       ${live[what]}`)
	}
	return lines
}

export async function expectedFingerprint() {
	const db = await freshDatabase()
	const sql = readFileSync('supabase/tests/fingerprint.sql', 'utf8')
	return (await db.rows<{ fingerprint: Fingerprint }>(sql))[0].fingerprint
}

if (import.meta.filename === process.argv[1]) {
	const file = process.argv[2]
	if (!file) {
		console.error('usage: npm run db:compare -- <file with the answer to supabase/tests/fingerprint.sql>')
		process.exit(2)
	}
	const saved = JSON.parse(readFileSync(file, 'utf8'))
	const row = Array.isArray(saved) ? saved[0] : saved
	const live = typeof row.fingerprint === 'string' ? JSON.parse(row.fingerprint) : (row.fingerprint ?? row)
	const expected = await expectedFingerprint()
	const lines = difference(expected, live)
	console.log(lines.join('\n') || `The live database matches the migrations (${Object.keys(expected).length} facts).`)
	process.exit(lines.length ? 1 : 0)
}
