import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { runTask } from '../task.mjs'
import { integrityProblems } from '../verify.mjs'

const HERE = import.meta.dirname
const temp = () => realpathSync(mkdtempSync(join(tmpdir(), 'harness-test-')))

/** a tiny project whose checks are green while src/state.txt says «green» */
function project() {
	const dir = temp()
	mkdirSync(join(dir, 'harness'))
	mkdirSync(join(dir, 'src'))
	writeFileSync(join(dir, 'src/state.txt'), 'green')
	writeFileSync(join(dir, '.gitignore'), '.harness\n')
	writeFileSync(
		join(dir, 'harness/verify.mjs'),
		`import { readFileSync } from 'node:fs'
export const baseOf = () => 'HEAD'
export const verify = async () => {
	const ok = readFileSync(new URL('../src/state.txt', import.meta.url), 'utf8') !== 'red'
	return { ok, report: ok ? 'ok' : 'FAIL tests' }
}
if (import.meta.filename === process.argv[1]) { const r = await verify(); console.log(r.report); process.exit(r.ok ? 0 : 1) }`,
	)
	const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', ...a], { cwd: dir })
	git('init', '-q')
	git('add', '-A')
	git('commit', '-qm', 'start')
	return dir
}

async function play(plan, prepare = () => {}) {
	const cwd = project()
	prepare(cwd)
	const notes = temp()
	writeFileSync(join(notes, 'plan.json'), JSON.stringify(plan))
	process.env.HARNESS_CLAUDE_BIN = join(HERE, 'fake-claude.mjs')
	process.env.FAKE_CLAUDE_PLAN = notes
	process.env.SECRET_TOKEN = 'must not leak'
	const result = await runTask({ cwd, ticket: 'fix it' })
	const calls = readFileSync(join(notes, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
	return { result, calls, cwd }
}
const route = (size) => ({ session: 'r', out: { size, reason: '' } })
const work = (text, extra) => ({ session: 'w', write: { 'src/state.txt': text }, out: { status: 'done', summary: text, files: [], open_questions: [] }, ...extra })
const verdict = (accept) => ({ session: `j${accept}`, out: { accept, problems: accept ? [] : ['1:6 is shown as 6:1'] } })
const flag = (call, name) => call.args.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=')

test('small: router, worker and judge, each on its own model, without secrets or MCP', async () => {
	const { result, calls, cwd } = await play([route('small'), work('fixed'), verdict(true)])
	assert.equal(result.status, 'ready-for-review')
	assert.deepEqual(calls.map((c) => flag(c, 'model')), ['claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6'])
	assert.ok(calls.every((c) => c.args.includes('--strict-mcp-config') && !c.env.includes('SECRET_TOKEN')))
	assert.ok(!flag(calls[2], 'tools').includes('Edit'), 'the judge cannot edit')
	assert.match(calls[2].prompt, /\+fixed/)
	assert.match(readFileSync(join(cwd, '.harness/journal.jsonl'), 'utf8'), /ready-for-review/)
})

test('what the judge noticed outside the ticket reaches the person', async () => {
	const { result, calls } = await play([
		route('small'),
		work('fixed'),
		{ session: 'j', out: { accept: true, problems: ['the profile has the same bug'] } },
	])
	assert.equal(result.status, 'ready-for-review')
	assert.match(result.why, /the profile has the same bug/)
	assert.equal(flag(calls[0], 'tools'), '', 'the router has no tools')
})

test('red checks go back to the same session, and its cost is not counted twice', async () => {
	const { result, calls } = await play([
		route('medium'),
		work('red', { cost: 1 }),
		work('fixed', { cost: 1.5 }),
		verdict(true),
	])
	assert.equal(result.status, 'ready-for-review')
	assert.equal(flag(calls[2], 'resume'), 'w')
	assert.match(calls[2].prompt, /FAIL tests/)
	assert.equal(result.cost.toFixed(2), '1.70') // 0.1 router + 1.5 the whole worker session + 0.1 judge
})

test('«done» with red checks ends with a person, never with a judge', async () => {
	const { result, calls } = await play([route('small'), work('red'), work('red'), work('red')])
	assert.equal(result.status, 'needs-human')
	assert.equal(calls.length, 4)
})

test('a rejected change gets one more round, then a person', async () => {
	const { result, calls } = await play([route('small'), work('a'), verdict(false), work('b'), verdict(false)])
	assert.equal(result.status, 'needs-human')
	assert.match(calls[3].prompt, /1:6 is shown as 6:1/)
	assert.equal(calls.length, 5)
})

test('large: the steps of the plan run one after another', async () => {
	const step = (goal) => ({ goal, files: [], done_when: '' })
	const { result, calls } = await play([
		route('large'),
		{ session: 'p', out: { steps: [step('one'), step('two')] } },
		work('first', { session: 'w1' }),
		work('second', { session: 'w2' }),
		verdict(true),
	])
	assert.equal(result.status, 'ready-for-review')
	assert.match(calls[3].prompt, /step 2 of 2: two[\s\S]*Earlier steps: first/)
})

test('the budget stops the run', async () => {
	const { result, calls } = await play([route('small'), work('red', { cost: 4 })])
	assert.equal(result.status, 'needs-human')
	assert.equal(calls.length, 2)
})

test('files that lay around before the run are neither judged nor staged', async () => {
	const { calls, cwd } = await play([route('small'), work('fixed'), verdict(true)], (dir) =>
		writeFileSync(join(dir, 'mine.sql'), 'private'),
	)
	assert.doesNotMatch(calls[2].prompt, /mine\.sql/)
	assert.match(execFileSync('git', ['status', '--porcelain'], { cwd, encoding: 'utf8' }), /\?\? mine\.sql/)
})

test('Stop hook: blocks red three times, then lets go; stays silent when green or unchanged', () => {
	const dir = project()
	mkdirSync(join(dir, '.claude'))
	cpSync(join(HERE, '../../.claude/hooks'), join(dir, '.claude/hooks'), { recursive: true })
	const stop = () => {
		const r = spawnSync('node', [join(dir, '.claude/hooks/stop-verify.mjs')], {
			input: JSON.stringify({ session_id: dir, cwd: dir }),
			env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
			encoding: 'utf8',
		})
		assert.equal(r.status, 0, r.stderr)
		return r.stdout ? JSON.parse(r.stdout) : null
	}
	assert.equal(stop(), null)
	writeFileSync(join(dir, 'src/state.txt'), 'red')
	for (let i = 0; i < 3; i++) assert.equal(stop().decision, 'block')
	assert.match(stop().systemMessage, /RED/)
	writeFileSync(join(dir, 'src/state.txt'), 'fixed')
	assert.equal(stop(), null)
})

test('skipped, focused and deleted tests are caught', () => {
	const diff = "+++ b/src/a.test.ts\n+\tit.skip('x', () => {})\n+++ b/src/a.ts\n+const only = it.only"
	assert.equal(integrityProblems(diff, []).length, 1)
	assert.equal(integrityProblems('', ['src/b.test.ts', 'src/b.ts']).length, 1)
})
