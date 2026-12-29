#!/usr/bin/env node
/**
 * The exam: bugs this project has already closed, solved again from the commit before the fix.
 *   node harness/exam/exam.mjs control                     free: nothing = 0 %, real fix = 100 %
 *   node harness/exam/exam.mjs run --variant core --yes    paid: bare | plugin | bare,plugin | core | orchestrated
 *   node harness/exam/exam.mjs judge --yes                 paid: does the judge tell good from broken
 * Options: --only a,b · --repeat 2 · --jobs 2 (default) · --model opus · --budget 3 (dollars per task)
 * The agent gets a copy without git history; the hidden tests are put in after it has finished.
 */
import { execFile, execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { claude, git, save } from '../lib.mjs'
import { judgePrompt, runTask, VERDICT_SCHEMA } from '../task.mjs'

import { attempt, metadata, prepare, schedule } from './trial.mjs'

const REPO = join(import.meta.dirname, '..', '..')
const CACHE = join(homedir(), '.cache', 'tennis-harness')
const OVERLAY = ['CLAUDE.md', '.claude/settings.json', '.claude/hooks', '.claude/skills', 'harness/verify.mjs']
const isTest = (f) => /__tests__\/|\.test\.tsx?$|^src\/test\/|^vitest\.config\.ts$/.test(f)

const { values: opt, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		variant: { type: 'string', default: 'core' },
		only: { type: 'string' },
		repeat: { type: 'string', default: '1' },
		jobs: { type: 'string', default: '2' },
		model: { type: 'string', default: 'opus' },
		budget: { type: 'string', default: '3' },
		yes: { type: 'boolean', default: false },
	},
})
const tasks = JSON.parse(readFileSync(join(import.meta.dirname, 'tasks.json'), 'utf8')).filter(
	(t) => !opt.only || opt.only.split(',').includes(t.commit),
)
const textOf = (t) => (t.contract ? `${t.ticket}\n\nТехнічні умови: ${t.contract}` : t.ticket)

const exec = (cwd, cmd, args) =>
	new Promise((resolve) => {
		execFile(cmd, args, { cwd, maxBuffer: 1e8, env: { ...process.env, CI: '1', NO_COLOR: '1', HARNESS_WORKERS: '3' } }, (e, out, err) =>
			resolve({ ok: !e, out: out + err }),
		)
	})

/** node_modules exactly as locked at that commit; installed once per lockfile */
function deps(ref) {
	const dir = join(CACHE, 'deps', git(REPO, 'rev-parse', '--short', `${ref}:package-lock.json`).trim())
	if (!existsSync(join(dir, 'node_modules', '.package-lock.json'))) {
		mkdirSync(dir, { recursive: true })
		for (const f of ['package.json', 'package-lock.json'])
			writeFileSync(join(dir, f), git(REPO, 'show', `${ref}:${f}`))
		execFileSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: dir })
	}
	return join(dir, 'node_modules')
}

const spare = new Map()

/** Copying node_modules is the slow part, so the free modes hand a used copy to the next workspace. */
async function takeModules(source, target) {
	const ready = spare.get(source)?.pop()
	if (ready) return renameSync(ready, target)
	// copy-on-write on macOS, so a copy costs no disk
	const flags = process.platform === 'darwin' ? '-cR' : '-R'
	const r = await exec(CACHE, 'cp', [flags, source, target])
	if (!r.ok) throw new Error(r.out)
}

/** only after runs without an agent: an agent could have changed the copy */
function release(dir, ref) {
	const modules = join(dir, 'node_modules')
	rmSync(join(modules, '.tmp'), { recursive: true, force: true })
	rmSync(join(modules, '.vite'), { recursive: true, force: true })
	const parked = `${dir}.modules`
	renameSync(modules, parked)
	rmSync(dir, { recursive: true, force: true })
	const source = deps(ref)
	spare.set(source, [...(spare.get(source) ?? []), parked])
}

async function workspace(ref, name, overlay, variant) {
	const dir = join(CACHE, 'work', `${process.pid}`, name)
	mkdirSync(dir, { recursive: true })
	const tar = execFileSync('git', ['archive', ref], { cwd: REPO, maxBuffer: 1e9 })
	execFileSync('tar', ['-x', '-C', dir], { input: tar })
	await takeModules(deps(ref), join(dir, 'node_modules'))
	if (variant) prepare(dir, variant)
	if (overlay) {
		for (const f of OVERLAY)
			if (existsSync(join(REPO, f))) cpSync(join(REPO, f), join(dir, f), { recursive: true })
		const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
		pkg.scripts.verify = 'node harness/verify.mjs'
		writeFileSync(join(dir, 'package.json'), `${JSON.stringify(pkg, null, '\t')}\n`)
	}
	git(dir, 'init', '-q')
	writeFileSync(join(dir, '.git', 'info', 'exclude'), '.harness\n')
	git(dir, 'add', '-A')
	if (variant === 'plugin') git(dir, 'add', '-f', 'harness.config.json')
	git(dir, '-c', 'user.name=exam', '-c', 'user.email=exam@localhost', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'start')
	return dir
}

/** A sleeping laptop turns a good answer into a timeout, so notice sleep and check again. */
let sleeps = 0
let tick = Date.now()
setInterval(() => {
	if (Date.now() - tick > 30_000) sleeps++
	tick = Date.now()
}, 2_000).unref()

async function whileAwake(check, passed) {
	for (let attempt = 1; ; attempt++) {
		const before = sleeps
		const r = await check()
		await new Promise((resolve) => setTimeout(resolve, 2_100))
		if (passed(r) || sleeps === before || attempt === 4) return r
	}
}

const grade = (dir, commit) => whileAwake(() => gradeOnce(dir, commit), (r) => r.pass)

/** the tests as they were after the real fix; the agent's own versions do not count */
async function gradeOnce(dir, commit) {
	const files = git(REPO, 'ls-tree', '-r', '--name-only', commit).split('\n').filter(isTest)
	for (const f of files) save(join(dir, f), git(REPO, 'show', `${commit}:${f}`))
	const suites = files.filter((f) => f.includes('.test.'))
	const [tests, types] = await Promise.all([
		exec(dir, 'npx', ['vitest', 'run', '--maxWorkers=3', '--testTimeout=30000', ...suites]),
		exec(dir, 'npx', ['tsc', '-b', '--pretty', 'false']),
	])
	const clean = tests.out.match(/Tests .*/)?.[0] ?? tests.out.slice(-300)
	return { pass: tests.ok && types.ok, tests: tests.ok, types: types.ok, note: `${clean} ${types.ok ? '' : types.out.slice(0, 300)}`.trim() }
}

async function pool(items, size, work) {
	const queue = [...items.entries()]
	const out = []
	await Promise.all(
		Array.from({ length: Math.min(size, queue.length) }, async () => {
			for (let next = queue.shift(); next; next = queue.shift()) {
				out[next[0]] = await work(next[1])
				process.stderr.write(`${out.filter(Boolean).length}/${items.length} `)
			}
		}),
	)
	return out
}

function report(name, rows) {
	const passed = rows.filter((r) => r.pass).length
	const cost = rows.reduce((a, r) => a + (r.cost ?? 0), 0)
	const secs = rows.reduce((a, r) => a + (r.ms ?? 0), 0) / 1000
	for (const r of rows)
		console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.commit} ${r.cost ? `$${r.cost.toFixed(2)} ${Math.round(r.ms / 1000)}s ` : ''}${r.slept ? '(the computer slept: repeat this one) ' : ''}${r.note}`)
	console.log(
		`\n${name}: ${passed}/${rows.length} = ${Math.round((100 * passed) / rows.length)}% · $${cost.toFixed(2)} total · $${passed ? (cost / passed).toFixed(2) : '—'} per solved · ${Math.round(secs / rows.length)}s average`,
	)
	const file = join(REPO, '.harness', 'results', `${new Date().toISOString().replace(/[:.]/g, '-')}-${name}.json`)
	save(file, JSON.stringify({ name, options: opt, harness: git(REPO, 'rev-parse', '--short', 'HEAD').trim(), rows }, null, 2))
	return passed
}

async function control() {
	for (const t of tasks) deps(`${t.commit}^`)
	const jobs = tasks.flatMap((t) => [
		{ t, fixed: false },
		{ t, fixed: true },
	])
	const rows = await pool(jobs, Number(opt.jobs), async ({ t, fixed }) => {
		const { commit } = t
		const ref = fixed ? commit : `${commit}^`
		const dir = await workspace(ref, `control-${commit}-${fixed}`, true)
		const out = []
		if (!fixed) {
			const r = await whileAwake(() => exec(dir, 'node', ['harness/verify.mjs']), (v) => v.ok)
			const note = r.ok ? 'checks are green at the start' : r.out.slice(0, 900)
			out.push({ kind: 'start', commit, pass: r.ok, note })
		}
		out.push({ kind: fixed ? 'fix' : 'nothing', commit, ...(await grade(dir, commit)) })
		release(dir, ref)
		return out
	}).then((r) => r.flat())
	const by = (kind) => rows.filter((r) => r.kind === kind)
	const n = tasks.length
	const good =
		(report('control-start', by('start')) === n) &
		(report('control-nothing', by('nothing')) === 0) &
		(report('control-fix', by('fix')) === n)
	console.log(good ? '\nThe exam can be trusted.' : '\nTHE EXAM IS BROKEN: do not use its numbers.')
	return good
}

async function solve(t, n) {
	const name = `${opt.variant}-${t.commit}-${n}`
	const dir = await workspace(`${t.commit}^`, name, opt.variant !== 'bare')
	const started = Date.now()
	const sleptBefore = sleeps
	let r
	if (opt.variant === 'orchestrated') {
		cpSync(join(REPO, 'harness', 'lib.mjs'), join(dir, 'harness', 'lib.mjs'))
		git(dir, 'add', '-A')
		git(dir, '-c', 'user.name=exam', '-c', 'user.email=exam@localhost', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'orchestrator')
		r = await runTask({ cwd: dir, ticket: textOf(t) })
	} else {
		r = await claude({
			cwd: dir,
			prompt: textOf(t),
			model: opt.model,
			write: true,
			budget: opt.budget,
			turns: 60,
			log: join(REPO, '.harness', 'exam-logs', `${name}.json`),
		})
	}
	const ms = Date.now() - started
	const graded = await grade(dir, t.commit)
	return { commit: t.commit, ...graded, cost: r.cost, ms, slept: sleeps > sleptBefore, claimed: r.status ?? (r.ok ? 'done' : r.error), usage: r.usage, trail: r.trail }
}

/** drop one hunk at a time until the hidden tests go red: a realistic half-done fix */
async function brokenDiff(t) {
	const files = git(REPO, 'show', '--format=', '--name-only', t.commit).split('\n').filter((f) => f.startsWith('src/lib/') && !isTest(f) && f.endsWith('.ts'))
	for (const f of files) {
		const [head, ...hunks] = git(REPO, 'show', '--format=', t.commit, '--', f).split(/^(?=@@ )/m)
		for (let i = hunks.length - 1; hunks.length > 1 && i >= 0; i--) {
			const dir = await workspace(t.commit, `half-${t.commit}`, false)
			save(join(dir, '.git', 'hunk.patch'), head + hunks[i])
			const undone = await exec(dir, 'git', ['apply', '-R', '--recount', '.git/hunk.patch'])
			const g = undone.ok ? await grade(dir, t.commit) : {}
			release(dir, t.commit)
			if (!g.types || g.tests) continue
			return head + hunks.filter((_, j) => j !== i).join('')
		}
	}
	return null
}

async function judge() {
	const rows = await pool(tasks, Number(opt.jobs), async (t) => {
		const src = git(REPO, 'show', '--format=', '--name-only', t.commit).split('\n').filter((f) => f.startsWith('src/') && !isTest(f))
		const cases = [['good', git(REPO, 'show', '--format=', t.commit, '--', ...src), true]]
		const broken = await brokenDiff(t)
		if (broken) cases.push(['broken', broken, false])
		const out = []
		for (const [kind, diff, expected] of cases) {
			const dir = await workspace(`${t.commit}^`, `judge-${t.commit}-${kind}`, false)
			const r = await claude({ cwd: dir, prompt: judgePrompt(textOf(t), diff), schema: VERDICT_SCHEMA, model: opt.model, budget: opt.budget, turns: 25, log: join(REPO, '.harness', 'exam-logs', `judge-${opt.model}-${t.commit}-${kind}.json`) })
			out.push({ commit: `${t.commit}-${kind}`, pass: r.ok && r.data.accept === expected, cost: r.cost, ms: r.ms, note: r.ok ? `${r.data.accept ? 'accepted' : 'rejected'} ${r.data.problems[0]?.slice(0, 160) ?? ''}` : r.error })
		}
		return out
	})
	report(`judge-${opt.model}`, rows.flat())
}

const mode = positionals[0]
// a sleeping Mac freezes the run in the middle
if (process.platform === 'darwin')
	spawn('caffeinate', ['-i', '-w', `${process.pid}`], { stdio: 'ignore', detached: true }).unref()
process.on('exit', () => {
	if (mode !== 'run') rmSync(join(CACHE, 'work', `${process.pid}`), { recursive: true, force: true })
})
if (mode === 'control') process.exit((await control()) ? 0 : 1)
if (!['run', 'judge'].includes(mode) || !['bare', 'plugin', 'bare,plugin', 'plugin,bare', 'core', 'orchestrated'].includes(opt.variant)) {
	console.error('usage: exam.mjs control | run --variant bare|plugin|bare,plugin|core|orchestrated --yes | judge --yes')
	process.exit(2)
}
if (!opt.yes) {
	const runs = tasks.length * Number(opt.repeat) * opt.variant.split(',').length
	console.error(`This spends money or subscription limits: ${runs} task runs, capped near $${runs * Number(opt.budget)}. Add --yes to start.`)
	process.exit(2)
}
async function trial() {
	const variants = opt.variant.split(',')
	const plugin = join(REPO, '..', 'agent-harness', 'plugin')
	const info = metadata(REPO, plugin, opt.model, variants.includes('plugin'))
	if (!info.model || !tasks.length || !Number.isSafeInteger(+opt.repeat) || +opt.repeat < 1 ||
		(opt.only && tasks.length !== opt.only.split(',').length)) throw Error('Invalid model, tasks or repeat')
	const runs = schedule(tasks, +opt.repeat, variants)
	const id = new Date().toISOString().replace(/[:.]/g, '-')
	const file = join(REPO, '.harness', 'results', id + '-trial.json')
	const rows = []
	console.log(file)
	// Serialize pairs and remove each graded workspace before starting the next session.
	for (const { t, n, variant } of runs) {
		const name = [id, variant, t.commit, n].join('-')
		const row = { ...info, commit: t.commit, variant, repeat: n }
		const before = sleeps
		const started = Date.now()
		try {
			const dir = await workspace(t.commit + '^', name, false, variant)
			Object.assign(row, await attempt({
				cwd: dir, prompt: textOf(t), model: opt.model, write: true, budget: opt.budget, turns: 60,
				log: join(REPO, '.harness', 'exam-logs', name + '.json'),
			}, variant, plugin, () => grade(dir, t.commit), () => sleeps > before))
		} catch (e) {
			Object.assign(row, { status: 'exam-error', note: e.message, pass: null, cost: null,
				ms: Date.now() - started, slept: sleeps > before, claimed: 'unknown', falseDone: null,
				blocks: 0, denials: 0, recovered: false })
		}
		rows.push(row)
		save(file + '.tmp', JSON.stringify({ name: 'trial', options: opt, planned: runs.length, rows }, null, 2))
		renameSync(file + '.tmp', file)
		console.log(name, row.status, row.pass, row.slept ? 'sleep' : '', row.cost)
		rmSync(join(CACHE, 'work', String(process.pid), name), { recursive: true, force: true })
		if (row.status !== 'graded' || row.slept) process.exitCode = 1
		if (['plugin-load', 'missing-stop', 'hook-error', 'exam-error', 'cli'].includes(row.status)) break
	}
}

if (mode === 'judge') await judge()
else if (opt.variant.includes('plugin') || opt.variant === 'bare') await trial()
else {
	for (const t of tasks) deps(`${t.commit}^`)
	const runs = Array.from({ length: Number(opt.repeat) }, (_, n) => tasks.map((t) => [t, n + 1])).flat()
	report(`${opt.variant}-${opt.model}`, await pool(runs, Number(opt.jobs), ([t, n]) => solve(t, n)))
}
