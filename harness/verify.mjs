#!/usr/bin/env node
/**
 * The one check command: types, lint, tests and test-integrity in parallel, then the browser
 * checks if the change can be seen in the app.
 * Prints one line per check when green and only the useful tail when red, so a run costs an
 * agent little context. Lines starting with «look» do not fail the run: a person reads them first.
 * Exit code 0 = green, 1 = red.
 */
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { RULES } from '../.claude/hooks/guard.mjs'

const ROOT = process.env.HARNESS_ROOT ?? process.cwd()
const TAIL = 45
const TIMEOUT_MS = 180_000
const bin = (name) => join(ROOT, 'node_modules', '.bin', name)

/** the exam runs several copies at once and lowers this so the computer stays usable */
const WORKERS = process.env.HARNESS_WORKERS ? [`--maxWorkers=${process.env.HARNESS_WORKERS}`] : []

const CHECKS = [
	['types', bin('tsc'), ['-b', '--pretty', 'false']],
	['lint', bin('biome'), ['check', '.', '--colors=off', '--max-diagnostics=10']],
	// the default 5 s per test gives a false red on a loaded laptop
	['tests', bin('vitest'), ['run', '--reporter=dot', '--silent', '--testTimeout=30000', ...WORKERS]],
]

const BROWSER = ['browser', bin('playwright'), ['test', '-c', 'playwright.local.config.ts', '--reporter=dot']]
const VISIBLE =
	/^(src\/(?!.*(__tests__|\.test\.)).*\.(tsx?|css|json)|e2e-local\/.*|supabase\/migrations\/.*|index\.html|(vite|playwright\.local)\.config\.ts)$/

/** the sandbox of an agent's shell forbids listening on a port; the Stop hook runs outside it */
const canListen = () =>
	new Promise((resolve) => {
		const server = createServer()
		server.on('error', () => resolve(false))
		server.listen(0, '127.0.0.1', () => server.close(() => resolve(true)))
	})

const HOOKS = ['harness', process.execPath, ['--test', '--test-reporter=spec', 'harness/__tests__/*.test.mjs']]

function run([name, cmd, args]) {
	const started = Date.now()
	return new Promise((resolve) => {
		const child = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, NO_COLOR: '1', CI: '1' } })
		let out = ''
		const add = (chunk) => {
			out += chunk
		}
		child.stdout.on('data', add)
		child.stderr.on('data', add)
		const timer = setTimeout(() => {
			out += `\ntimed out after ${TIMEOUT_MS / 1000}s`
			child.kill('SIGKILL')
		}, TIMEOUT_MS)
		const done = (ok) => {
			clearTimeout(timer)
			resolve({ name, ok, out, ms: Date.now() - started })
		}
		child.on('error', (e) => {
			out += e.message
			done(false)
		})
		child.on('close', (code) => done(code === 0))
	})
}

/** Where this work started: committed changes are checked too, not only the working tree. */
export function baseOf(root) {
	try {
		return execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], {
			cwd: root,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
		}).trim()
	} catch {
		return 'HEAD'
	}
}

/** Ways to get a green run without fixing anything: skipped, focused or deleted tests. */
export function integrityProblems(diff, deleted) {
	const problems = deleted
		.filter((f) => /\.(test|spec)\.tsx?$/.test(f))
		.map((f) => `test file deleted: ${f}`)
	let file = ''
	for (const line of diff.split('\n')) {
		if (line.startsWith('+++ ')) file = line.slice(6)
		else if (
			/\.(test|spec)\.tsx?$/.test(file) &&
			/^\+.*\b(it|test|describe)\.(skip|only|todo)\b/.test(line)
		)
			problems.push(`${file}: ${line.slice(1).trim()} — skipped/focused tests are not allowed`)
	}
	return problems
}

const MAX_SHOWN = 3
const isTestCode = (f) => /\.(test|spec)\.tsx?$|\/__tests__\/|^supabase\/tests\/|^src\/test\//.test(f)

/**
 * Allowed, but a person should see it first: changed rules, and lines that disappeared from
 * existing tests. A line that only moved or was re-indented is not reported.
 */
export function needsALook(diff, changed) {
	const look = []
	const rules = changed.filter((f) => RULES.test(f) || f === 'package.json')
	if (rules.length > 0) look.push({ files: rules, text: `rules changed: ${rules.join(', ')}` })
	const files = new Map()
	let file = ''
	for (const line of diff.split('\n')) {
		if (/^--- (a\/|\/dev\/null)/.test(line)) continue
		if (line.startsWith('+++ ')) {
			file = line.slice(6)
			files.set(file, { gone: [], added: new Set() })
		} else if (line.startsWith('-')) files.get(file)?.gone.push(line.slice(1).trim())
		else if (line.startsWith('+')) files.get(file)?.added.add(line.slice(1).trim())
	}
	for (const [name, { gone, added }] of files) {
		const lost = gone.filter((l) => /\w/.test(l) && !/^(import\b|\/\/|\*|\/\*)/.test(l) && !added.has(l))
		if (!isTestCode(name) || lost.length === 0) continue
		const more = lost.length > MAX_SHOWN ? [`… and ${lost.length - MAX_SHOWN} more`] : []
		const head = `${name}: old test lines changed or removed: ${lost.length}`
		look.push({ files: [name], text: [head, ...lost.slice(0, MAX_SHOWN), ...more].join('\n       ') })
	}
	return look
}

/** Compares files, not commands, so it does not matter how a file was changed. */
export function verifyGit(root) {
	if (!existsSync(join(root, '.git'))) return { problems: [], look: [], visible: false, harness: false }
	const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
	const names = (...args) => git(...args).split('\n').filter(Boolean)
	const base = baseOf(root)
	const diff = git('diff', base, '--unified=0', '--no-renames', '--', 'src', 'supabase/tests')
	const deleted = names('diff', base, '--no-renames', '--name-only', '--diff-filter=D')
	const others = names('ls-files', '--others', '--exclude-standard')
	const untracked = others
		.filter((f) => /^(src|supabase\/tests)\/.*\.(test|spec)\.tsx?$/.test(f))
		.map((f) => `+++ b/${f}\n${readFileSync(join(root, f), 'utf8').replace(/^/gm, '+')}`)
	const changed = [...names('diff', base, '--no-renames', '--name-only'), ...others]
	// against main for what is shipped, against HEAD for what was committed on this branch
	const applied = [base, 'HEAD'].flatMap((ref) =>
		names('diff', ref, '--no-renames', '--name-only', '--diff-filter=MDT', '--', 'supabase/migrations'),
	)
	return {
		problems: [
			...integrityProblems([diff, ...untracked].join('\n'), deleted),
			...[...new Set(applied)]
				.sort()
				.map((f) => `${f}: an applied migration was changed. Restore it and add a new file with a later timestamp`),
		],
		look: needsALook(diff, changed),
		harness: changed.some((f) => /^(harness|\.claude\/hooks)\//.test(f)),
		visible: changed.some((f) => VISIBLE.test(f)),
	}
}

export async function verify() {
	const { problems, look, visible, harness } = verifyGit(ROOT)
	const integrity = { name: 'integrity', ok: problems.length === 0, out: problems.join('\n'), ms: 0 }
	const checks = harness && existsSync(join(ROOT, 'harness/__tests__')) ? [...CHECKS, HOOKS] : CHECKS
	const results = [integrity, ...(await Promise.all(checks.map(run)))]
	let skipped = ''
	// after the rest and only if it is green: a browser on broken code takes long and says little
	if (visible && existsSync(join(ROOT, 'playwright.local.config.ts')) && results.every((r) => r.ok)) {
		if (await canListen()) results.push(await run(BROWSER))
		else skipped = 'skip browser: this shell may not open ports. The Stop hook runs it when you finish.'
	}
	const lines = results.map((r) => {
		const head = `${r.ok ? 'ok  ' : 'FAIL'} ${r.name} (${(r.ms / 1000).toFixed(1)}s)`
		if (r.ok) return head
		return `${head}\n${r.out.trim().split('\n').slice(-TAIL).join('\n')}`
	})
	return { ok: results.every((r) => r.ok), look, report: [...look.map((l) => `look ${l.text}`), ...lines, skipped].filter(Boolean).join('\n') }
}

if (import.meta.filename === process.argv[1]) {
	const { ok, report, look } = await verify()
	console.log(process.argv.includes('--json') ? JSON.stringify({ ok, report, look }) : report)
	process.exit(ok ? 0 : 1)
}
