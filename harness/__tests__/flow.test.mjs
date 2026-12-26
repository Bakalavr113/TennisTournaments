import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { canSandbox, sandboxed } from '../../.claude/hooks/sandboxed.mjs'
import { summary } from '../../.claude/hooks/stop-journal.mjs'
import { runTask } from '../task.mjs'
import { integrityProblems, needsALook, verifyGit } from '../verify.mjs'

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
export const verify = async () => {
	const ok = readFileSync(new URL('../src/state.txt', import.meta.url), 'utf8') !== 'red'
	return { ok, report: ok ? 'ok' : 'FAIL tests' }
}
if (import.meta.filename === process.argv[1]) { const r = await verify(); console.log(process.argv.includes('--json') ? JSON.stringify(r) : r.report); process.exit(r.ok ? 0 : 1) }`,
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

test('an applied migration is caught whichever way it was changed', () => {
	const dir = mkdtempSync(join(tmpdir(), 'migrations-'))
	const git = (...args) =>
		execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, stdio: 'ignore' })
	const file = (name) => join(dir, 'supabase/migrations', name)
	mkdirSync(join(dir, 'supabase/migrations'), { recursive: true })
	for (const name of ['1.sql', '2.sql', '3.sql']) writeFileSync(file(name), `select '${name}';\n`)
	git('init', '-q')
	git('add', '.')
	git('commit', '-qm', 'applied')
	git('update-ref', 'refs/remotes/origin/main', 'HEAD')
	writeFileSync(file('4.sql'), 'select 4;')
	assert.deepEqual(verifyGit(dir).problems, [])
	git('add', '.')
	git('commit', '-qm', 'new one')
	assert.deepEqual(verifyGit(dir).problems, [])

	writeFileSync(file('1.sql'), 'select 100;') // edited, then committed
	git('commit', '-qam', 'edit')
	rmSync(file('2.sql'))
	renameSync(file('3.sql'), file('5.sql'))
	writeFileSync(file('4.sql'), 'select 400;') // committed on this branch, so it may be on dev
	assert.deepEqual(
		verifyGit(dir).problems.map((p) => p.match(/\d\.sql/)[0]),
		['1.sql', '2.sql', '3.sql', '4.sql'],
	)
	rmSync(dir, { recursive: true })
})

test('changed rules and old expectations are listed, new and moved ones are not', () => {
	const diff = [
		'--- a/src/a.test.ts',
		'+++ b/src/a.test.ts',
		'-\texpect(x).toBe(3)',
		'+\texpect(x).toBeDefined()',
		"-\tit('moved', run)",
		"+\t\tit('moved', run)",
		'--- /dev/null',
		'+++ b/src/new.test.ts',
		'+\texpect(y).toBe(1)',
		'--- a/src/a.ts',
		'+++ b/src/a.ts',
		'-const x = 3',
	].join('\n')
	const look = needsALook(diff, ['src/a.ts', 'biome.json', 'package.json', '.claude/hooks/guard.mjs'])
	assert.equal(look.length, 2)
	assert.match(look[0].text, /biome\.json, package\.json, \.claude\/hooks\/guard\.mjs/)
	assert.match(look[1].text, /src\/a\.test\.ts.*1.*\n.*toBe\(3\)$/)
	assert.deepEqual(needsALook('', ['src/a.ts']), [])
})

test('Stop hook: a changed rule is shown once, and again only after it changes again', () => {
	const dir = project()
	mkdirSync(join(dir, '.claude'))
	cpSync(join(HERE, '../../.claude/hooks'), join(dir, '.claude/hooks'), { recursive: true })
	const verify = join(dir, 'harness/verify.mjs')
	const look = "[{ files: ['biome.json', 'package.json'], text: 'rules changed: biome.json, package.json' }]"
	writeFileSync(verify, readFileSync(verify, 'utf8').replace('return { ok,', `return { look: ${look}, ok,`))
	const change = (name, text) => {
		writeFileSync(join(dir, name), text)
		const r = spawnSync('node', [join(dir, '.claude/hooks/stop-verify.mjs')], {
			input: JSON.stringify({ session_id: dir, cwd: dir }),
			env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
			encoding: 'utf8',
		})
		assert.equal(r.status, 0, r.stderr)
		return r.stdout && JSON.parse(r.stdout).systemMessage
	}
	assert.match(change('biome.json', '{}'), /rules changed: biome\.json, package\.json$/)
	assert.equal(change('src/a.ts', '1'), '')
	assert.match(change('biome.json', '{"a":1}'), /rules changed: biome\.json$/)
})

test('the session journal counts answers once and keeps no text', () => {
	const answer = (id, output_tokens) => ({ type: 'assistant', message: { id, model: 'claude-x', usage: { output_tokens } } })
	const hook = (hookEvent, command, stdout) => ({ type: 'attachment', attachment: { hookEvent, command, stdout: JSON.stringify(stdout) } })
	const lines = [
		{ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'private words' } },
		{ type: 'user', message: { content: [{ type: 'tool_result', content: 'private output' }] } },
		answer('a', 1),
		answer('a', 5),
		answer('b', 7),
		hook('PreToolUse', 'node guard.mjs', { hookSpecificOutput: { permissionDecision: 'deny', permissionDecisionReason: 'no' } }),
		hook('Stop', '', { decision: 'block', reason: 'Not done: checks are red (attempt 1 of 3).' }),
	].map((l) => JSON.stringify(l))
	const s = summary([...lines, '{"cut in ha'])
	assert.deepEqual([s.prompts, s.red, s.models['claude-x'].answers, s.models['claude-x'].output], [1, 1, 2, 12])
	assert.deepEqual(s.guard, { 'deny: no': 1 })
	assert.doesNotMatch(JSON.stringify(s), /private/)
})

// inside another sandbox (an agent's shell, verify itself) macOS cannot start a second one
test('checks started by a hook cannot read keys, touch hooks or leave the project', { skip: !canSandbox() }, () => {
	const dir = project()
	mkdirSync(join(dir, '.claude/hooks'), { recursive: true })
	const key = `.${'env'}.production`
	writeFileSync(join(dir, key), 'FAKE=1')
	writeFileSync(join(dir, `.${'env'}.example`), 'NAME=')
	writeFileSync(
		join(dir, 'probe.mjs'),
		`import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
const can = (f) => { try { f(); return true } catch { return false } }
const port = await new Promise((r) => { const s = createServer().on('error', () => r(false)).listen(0, '127.0.0.1', () => s.close(() => r(true))) })
const web = await fetch('https://1.1.1.1', { signal: AbortSignal.timeout(5000) }).then(() => true, () => false)
console.log(JSON.stringify({ port, web,
	key: can(() => readFileSync('${key}')), childKey: can(() => execFileSync('cat', ['${key}'], { stdio: 'pipe' })),
	example: can(() => readFileSync('${key.replace('production', 'example')}')),
	hook: can(() => writeFileSync('.claude/hooks/x', '')), home: can(() => writeFileSync(homedir() + '/harness-probe.tmp', '')),
	src: can(() => writeFileSync('src/x', '')) }))`,
	)
	const [cmd, args] = sandboxed(dir, 'node', ['probe.mjs'])
	assert.deepEqual(JSON.parse(execFileSync(cmd, args, { cwd: dir, encoding: 'utf8' })), {
		port: true, web: false, key: false, childKey: false, example: true, hook: false, home: false, src: true,
	})
})
