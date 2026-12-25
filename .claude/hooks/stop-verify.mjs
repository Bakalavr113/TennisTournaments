#!/usr/bin/env node
/**
 * Stop: «done» is accepted only when the check command is green.
 * Skips when nothing that is checked has changed since the last green run, and gives up after
 * MAX_BLOCKS red runs in a row so an unfixable failure reaches the person instead of looping.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const MAX_BLOCKS = 3
const WATCHED = ['src', 'scripts', 'supabase', '*.ts', '*.json', 'index.html', 'harness', '.claude', '.github']

const event = JSON.parse(readFileSync(0, 'utf8'))
const root = process.env.CLAUDE_PROJECT_DIR ?? event.cwd
const git = (...args) =>
	execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

process.env.HARNESS_ROOT = root
const { baseOf, verify } = await import(join(root, 'harness', 'verify.mjs'))
const base = baseOf(root)
const changed = git('diff', base, '--', ...WATCHED)
const untracked = git('ls-files', '--others', '--exclude-standard', '--', ...WATCHED)
	.split('\n')
	.filter(Boolean)
if (!changed && untracked.length === 0) process.exit(0)

const hash = createHash('sha1').update(git('rev-parse', base)).update(changed)
for (const path of untracked) hash.update(path).update(readFileSync(join(root, path)))
const state = hash.digest('hex')

const dir = join(tmpdir(), 'tennis-harness')
mkdirSync(dir, { recursive: true })
const file = (name) => join(dir, createHash('sha1').update(name).digest('hex'))
const greenFile = file(`green:${root}`)
const blocksFile = file(`blocks:${root}:${event.session_id}`)
const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
if (read(greenFile) === state) process.exit(0)

const blocks = Number(read(blocksFile) || 0)
const { ok, report, look = [] } = await verify()
if (ok) {
	writeFileSync(greenFile, state)
	writeFileSync(blocksFile, '0')
	if (look.length > 0)
		console.log(JSON.stringify({ systemMessage: `Checks are green. Look at these changes first:\n${look.join('\n')}` }))
} else if (blocks >= MAX_BLOCKS) {
	writeFileSync(blocksFile, '0')
	console.log(
		JSON.stringify({
			systemMessage: `Checks are still RED after ${MAX_BLOCKS} attempts:\n${report}`,
		}),
	)
} else {
	writeFileSync(blocksFile, String(blocks + 1))
	console.log(
		JSON.stringify({
			decision: 'block',
			reason: `Not done: checks are red (attempt ${blocks + 1} of ${MAX_BLOCKS}). Fix the cause, never the check. If it cannot be fixed, say so plainly.\n${report}`,
		}),
	)
}
