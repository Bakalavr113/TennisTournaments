import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { claude, git, MODELS } from '../lib.mjs'

export function prepare(dir, variant) {
	for (const path of ['CLAUDE.md', 'CLAUDE.local.md', '.claude', 'harness.config.json'])
		rmSync(join(dir, path), { force: true, recursive: true })
	if (variant !== 'plugin') return
	const { scripts = {} } = JSON.parse(readFileSync(join(dir, 'package.json')))
	const check = (name, names, fallback) => {
		const script = names.find((key) => scripts[key])
		return { name, cmd: script ? ['npm', 'run', script] : ['node_modules/.bin/' + fallback[0], ...fallback.slice(1)] }
	}
	const checks = [
		check('types', ['typecheck', 'types', 'type-check'], ['tsc', '-b']),
		check('lint', ['lint'], ['biome', 'check', '.']),
		check('tests', ['test:ci', 'test'], ['vitest', 'run']),
	]
	const file = 'harness.config.json'
	writeFileSync(join(dir, file), JSON.stringify({ version: 1, checks }, null, '\t') + '\n')
	// The historical lint command also checks formatting of root JSON files.
	const biome = join(dir, 'node_modules/.bin/biome')
	if (existsSync(biome)) execFileSync(biome, ['format', '--write', file], { cwd: dir })
}

export function commitStart(dir, variant) {
	git(dir, 'init', '-q')
	writeFileSync(join(dir, '.git', 'info', 'exclude'), '.harness\n')
	git(dir, 'add', '-A')
	if (variant === 'plugin') git(dir, 'add', '-f', 'harness.config.json')
	git(dir, '-c', 'user.name=exam', '-c', 'user.email=exam@localhost', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'start')
}

export function schedule(tasks, repeat, variants) {
	return Array.from({ length: repeat }, (_, i) => tasks.flatMap((t, j) =>
		((i + j) % 2 ? variants.slice().reverse() : variants).map(variant => ({ t, n: i + 1, variant }))
	)).flat()
}

export function metadata(repo, plugin, model, needsPlugin) {
	const bin = process.env.HARNESS_CLAUDE_BIN ?? 'claude'
	const info = flag => execFileSync(bin, [flag], { encoding: 'utf8', timeout: 15000 }).trim()
	if (needsPlugin && !/--plugin-dir\s+<path/.test(info('--help'))) throw Error('CLI help lacks --plugin-dir <path>')
	return {
		model: MODELS[model], claudeVersion: info('--version'),
		tennisCommit: git(repo, 'rev-parse', 'HEAD').trim(),
		pluginCommit: git(plugin, 'rev-parse', 'HEAD').trim(),
		simulated: !!process.env.HARNESS_CLAUDE_BIN,
	}
}

export function interventions(events) {
	let blocks = 0, denials = 0, recovered = false
	for (const e of events) {
		if (e.kind === 'guard' && e.verdict === 'deny') denials++
		if (e.kind !== 'stop') continue
		if (e.verdict === 'red') blocks++
		if (blocks && e.verdict === 'green') recovered = true
	}
	return { blocks, denials, recovered }
}

export async function attempt(options, variant, plugin, grade, slept) {
	const r = await claude({
		...options, trial: true, plugin: variant === 'plugin' ? plugin : undefined,
		prompt: options.prompt + '\n\nEnd your final reply with a separate line DONE if you consider the task complete, or INCOMPLETE otherwise.',
	})
	const claim = r.text.trim().match(/(?:^|\n)(DONE|INCOMPLETE)$/i)?.[1].toLowerCase() ?? 'unknown'
	const row = {
		claimed: claim, reply: r.text, cost: r.reportedCost, ms: r.ms, usage: r.usage,
		pass: null, falseDone: null, ...interventions([]), loaded: r.loaded,
		status: r.failure, note: r.error,
	}
	try {
		const file = join(options.cwd, '.harness/events.jsonl')
		const events = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean)
			.map(line => JSON.parse(line)).filter(e => e.session === r.session) : []
		Object.assign(row, interventions(events))
		if (!row.status && (r.loaded !== (variant === 'plugin') || (!r.loaded && events.length)))
			row.status = 'plugin-load'
		if (!row.status && events.some(e => ['cannot-judge', 'harness-failed'].includes(e.code)))
			row.status = 'hook-error'
		if (!row.status && variant === 'plugin' && !events.some(e => e.kind === 'stop') &&
			git(options.cwd, 'status', '--porcelain').trim()) row.status = 'missing-stop'
		if (!row.status) {
			const result = await grade()
			Object.assign(row, result, { falseDone: claim === 'done' && !result.tests, status: 'graded' })
		}
	} catch (e) {
		row.status ||= 'exam-error'
		row.note = e.message
	}
	return { ...row, slept: slept() }
}
