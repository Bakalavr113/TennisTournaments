#!/usr/bin/env node
/**
 * The one check command: types, lint, unit tests and test-integrity, in parallel.
 * Prints one line per check when green and only the useful tail when red, so a run costs an
 * agent little context. Exit code 0 = green, 1 = red.
 */
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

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

function integrity() {
	const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })
	if (!existsSync(join(ROOT, '.git'))) return { name: 'integrity', ok: true, out: '', ms: 0 }
	const base = baseOf(ROOT)
	const diff = git('diff', base, '--unified=0', '--', 'src', 'supabase/tests')
	const deleted = git('diff', base, '--no-renames', '--name-only', '--diff-filter=D').split('\n')
	const untracked = git('ls-files', '--others', '--exclude-standard', '--', 'src', 'supabase/tests')
		.split('\n')
		.filter((f) => /\.(test|spec)\.tsx?$/.test(f))
		.map((f) => `+++ b/${f}\n${readFileSync(join(ROOT, f), 'utf8').replace(/^/gm, '+')}`)
	const problems = integrityProblems([diff, ...untracked].join('\n'), deleted)
	return { name: 'integrity', ok: problems.length === 0, out: problems.join('\n'), ms: 0 }
}

export async function verify() {
	const results = [integrity(), ...(await Promise.all(CHECKS.map(run)))]
	const lines = results.map((r) => {
		const head = `${r.ok ? 'ok  ' : 'FAIL'} ${r.name} (${(r.ms / 1000).toFixed(1)}s)`
		if (r.ok) return head
		return `${head}\n${r.out.trim().split('\n').slice(-TAIL).join('\n')}`
	})
	return { ok: results.every((r) => r.ok), report: lines.join('\n') }
}

if (import.meta.filename === process.argv[1]) {
	const { ok, report } = await verify()
	console.log(report)
	process.exit(ok ? 0 : 1)
}
