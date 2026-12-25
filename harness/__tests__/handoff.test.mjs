import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const HOOK = join(import.meta.dirname, '../../.claude/hooks/stop-handoff.mjs')
const answer = (tokens, extra) =>
	JSON.stringify({ type: 'assistant', message: { usage: { input_tokens: 5, cache_read_input_tokens: tokens } }, ...extra })

function stop(lines, { handoffAge, env = {}, event = {} } = {}) {
	const dir = mkdtempSync(join(tmpdir(), 'handoff-test-'))
	writeFileSync(join(dir, 't.jsonl'), lines.join('\n'))
	if (handoffAge !== undefined) {
		writeFileSync(join(dir, 'HANDOFF.md'), 'x')
		const at = Date.now() / 1000 - handoffAge
		utimesSync(join(dir, 'HANDOFF.md'), at, at)
	}
	const r = spawnSync('node', [HOOK], {
		input: JSON.stringify({ cwd: dir, transcript_path: join(dir, 't.jsonl'), ...event }),
		env: { PATH: process.env.PATH, CLAUDE_PROJECT_DIR: dir, HANDOFF_STALE_SECONDS: '3600', ...env },
		encoding: 'utf8',
	})
	assert.equal(r.status, 0, r.stderr)
	return r.stdout ? JSON.parse(r.stdout).decision : 'pass'
}
const big = [answer(200_000)]

test('asks only when the context is large and the handoff is missing or old', () => {
	assert.equal(stop([answer(100_000)]), 'pass')
	assert.equal(stop(big), 'block')
	assert.equal(stop(big, { handoffAge: 60 }), 'pass')
	assert.equal(stop(big, { handoffAge: 2400 }), 'block')
})
test('never loops, and leaves exam runs alone', () => {
	assert.equal(stop(big, { event: { stop_hook_active: true } }), 'pass')
	assert.equal(stop(big, { env: { HARNESS_RUN: '1' } }), 'pass')
})
test('counts the main conversation only, and starts over after a compaction', () => {
	assert.equal(stop([answer(20_000), answer(900_000, { isSidechain: true })]), 'pass')
	assert.equal(stop([...big, JSON.stringify({ type: 'system', subtype: 'compact_boundary' })]), 'pass')
	assert.equal(stop(['{"cut in half "usage"', ...big, '']), 'block')
})
