#!/usr/bin/env node
/**
 * Stop: «done» is accepted only when the check command is green.
 * Skips when nothing that is checked has changed since the last green run, and gives up after
 * MAX_BLOCKS red runs in a row so an unfixable failure reaches the person instead of looping.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sandboxed } from './sandboxed.mjs'

const MAX_BLOCKS = 3
const WATCHED = ['src', 'scripts', 'supabase', '*.ts', '*.json', 'index.html', 'harness', '.claude', '.github']

const event = JSON.parse(readFileSync(0, 'utf8'))
const root = process.env.CLAUDE_PROJECT_DIR ?? event.cwd
const git = (...args) =>
	execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: root, encoding: 'utf8' })
const base = mergeBase.status === 0 ? mergeBase.stdout.trim() : 'HEAD'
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
// verify.mjs and the tests may have been written by the agent a minute ago, so nothing of them runs
// in this process, which has the rights of the owner
const [cmd, args] = sandboxed(root, process.execPath, [join(root, 'harness', 'verify.mjs'), '--json'])
const run = spawnSync(cmd, args, {
	cwd: root,
	env: { ...process.env, HARNESS_ROOT: root },
	encoding: 'utf8',
	maxBuffer: 64 * 1024 * 1024,
})
let result
try {
	result = JSON.parse(run.stdout.trim().split('\n').pop())
} catch {
	result = { ok: false, report: `verify did not finish:\n${run.stdout}\n${run.stderr}`.slice(-3000) }
}
const { ok, report, look = [] } = result
if (ok) {
	writeFileSync(greenFile, state)
	writeFileSync(blocksFile, '0')
	// a list that repeats after every answer stops being read, so only what changed since it was shown
	const shownFile = file(`shown:${root}`)
	const shown = JSON.parse(read(shownFile) || '{}')
	const now = {}
	for (const path of look.flatMap((l) => l.files)) {
		const full = join(root, path)
		now[path] = createHash('sha1').update(existsSync(full) ? readFileSync(full) : 'deleted').digest('hex')
	}
	const fresh = (path) => shown[path] !== now[path]
	const news = look.flatMap(({ files, text }) => {
		if (!files.some(fresh)) return []
		return files.length > 1 ? [`rules changed: ${files.filter(fresh).join(', ')}`] : [text]
	})
	writeFileSync(shownFile, JSON.stringify(now))
	if (news.length > 0)
		console.log(JSON.stringify({ systemMessage: `Checks are green. Changed rules or old tests, look first:\n${news.join('\n')}` }))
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
