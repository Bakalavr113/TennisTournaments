import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const MODELS = {
	haiku: 'claude-haiku-5-5',
	sonnet: 'claude-sonnet-5-6',
	opus: 'claude-opus-5-6',
}

/** Only what the CLI needs: no tokens or keys from the shell reach the agent. */
const cleanEnv = () =>
	Object.fromEntries([
		['HARNESS_RUN', '1'],
		...['HOME', 'PATH', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'TMPDIR', 'TERM', 'FAKE_CLAUDE_PLAN']
			.filter((k) => process.env[k])
			.map((k) => [k, process.env[k]]),
	])

const READ_TOOLS = 'Read,Glob,Grep'
const WORK_TOOLS = 'Bash,Read,Edit,Write,Glob,Grep'
const ALLOWED = [
	'npm run verify',
	'npm test *',
	'npm test',
	'npm run lint',
	'npm run lint:fix',
	'npx vitest run *',
	'npx tsc *',
	'npx biome *',
	'git status *',
	'git diff *',
].map((c) => `Bash(${c})`)

/**
 * One headless Claude Code run. No MCP servers (so no database), no user settings or plugins, and
 * anything not allowed is refused instead of waiting for an answer.
 * `cost` is the CLI's own estimate; for a resumed session it is the total of the whole session.
 */
export function claude({
	cwd,
	prompt,
	model,
	schema,
	resume,
	write = false,
	tools = write ? WORK_TOOLS : READ_TOOLS,
	budget,
	turns,
	trial = false, plugin, timeoutMs = 20 * 60_000,
	log,
}) {
	const args = [
		'-p',
		...(trial ? ['--output-format=stream-json', '--verbose'] : ['--output-format=json']),
		`--model=${MODELS[model]}`,
		'--setting-sources=project',
		'--strict-mcp-config',
		'--permission-prompts=none',
		`--permission-mode=${write ? 'acceptEdits' : 'dontAsk'}`,
		`--tools=${tools}`,
		`--allowedTools=${write ? ALLOWED.join(',') : tools}`,
		`--max-turns=${turns}`,
		`--max-budget-usd=${budget}`,
	]
	if (plugin) args.push('--plugin-dir', plugin)
	if (schema) args.push(`--json-schema=${JSON.stringify(schema)}`)
	if (resume) args.push(`--resume=${resume}`)
	const started = Date.now()
	return new Promise((resolve) => {
		const child = spawn(process.env.HARNESS_CLAUDE_BIN ?? 'claude', args, { cwd, env: cleanEnv() })
		let out = ''
		let err = ''
		child.stdout.on('data', (c) => {
			out += c
		})
		child.stderr.on('data', (c) => {
			err += c
		})
		let timedOut = false, finished = false, force
		const timer = setTimeout(() => {
			timedOut = true
			child.kill('SIGTERM')
			force = setTimeout(() => child.kill('SIGKILL'), 5000)
		}, timeoutMs)
		const finish = (code) => {
			if (finished) return
			finished = true
			clearTimeout(force)
			clearTimeout(timer)
			let loaded = null
			let r = {}
			try {
				if (trial) {
					const messages = out.trim().split('\n').map(line => JSON.parse(line))
					const init = messages.find(m => m.type === 'system' && m.subtype === 'init')
					r = messages.findLast(m => m.type === 'result') ?? {}
					if (init?.session_id && init.session_id === r.session_id && Array.isArray(init.plugins))
						loaded = init.plugins.some(p => p.name === 'agent-harness')
				} else r = JSON.parse(out) ?? {}
			} catch {
				err ||= 'the CLI did not return JSON'
			}
			if (log) save(log, JSON.stringify({ model, prompt, code, err, result: r }, null, 2))
			const failure = timedOut ? 'timeout' : /max_budget/.test(r.subtype) ? 'budget'
				: code !== 0 || r.is_error || r.subtype !== 'success' || typeof r.result !== 'string' ? 'cli' : null
			resolve({
				failure, loaded, reportedCost: r.total_cost_usd ?? null,
				ok: !timedOut && code === 0 && !r.is_error && (!schema || !!r.structured_output),
				error: r.subtype && r.subtype !== 'success' ? r.subtype : err.slice(0, 300),
				text: typeof r.result === 'string' ? r.result : '',
				data: r.structured_output ?? null,
				session: r.session_id ?? null,
				cost: r.total_cost_usd ?? 0,
				turns: r.num_turns ?? null,
				usage: r.usage ?? null,
				ms: Date.now() - started,
			})
		}
		child.on('error', (e) => {
			err = e.message
			finish(1)
		})
		child.on('close', finish)
		child.stdin.on('error', () => {})
		child.stdin.end(prompt)
	})
}

export const git = (cwd, ...args) =>
	execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })

export function save(path, text) {
	mkdirSync(dirname(path), { recursive: true })
	writeFileSync(path, text)
}

export function journal(root, entry) {
	const path = join(root, '.harness', 'journal.jsonl')
	mkdirSync(dirname(path), { recursive: true })
	appendFileSync(path, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`)
}
