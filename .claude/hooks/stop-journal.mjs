#!/usr/bin/env node
/**
 * Stop: keeps one small file per session in .harness/sessions, so the harness is judged by what
 * happens in daily work. Numbers and the guard's own reasons only: no prompts, answers or commands.
 * Read them with `npm run harness:report`.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const parse = (text) => {
	try {
		return JSON.parse(text)
	} catch {
		return null
	}
}

export function summary(lines) {
	const s = { started: null, ended: null, prompts: 0, models: {}, guard: {}, red: 0, gaveUp: 0, handoffs: 0, compactions: 0 }
	// one answer is written as several lines that all repeat its usage: the last one counts
	const answers = new Map()
	for (const line of lines) {
		const e = parse(line)
		if (!e || e.isSidechain) continue
		if (e.timestamp) {
			s.started ??= e.timestamp
			s.ended = e.timestamp
		}
		if (e.subtype === 'compact_boundary') s.compactions++
		if (e.type === 'user' && !e.isMeta && !e.isCompactSummary) {
			const { content } = e.message ?? {}
			const results = Array.isArray(content) && content.some((c) => c.type === 'tool_result')
			if (content && !results && !JSON.stringify(content).includes('SYSTEM NOTIFICATION')) s.prompts++
		}
		if (e.type === 'assistant' && e.message?.usage && e.message.id)
			answers.set(e.message.id, { model: e.message.model, usage: e.message.usage })
		const hook = e.type === 'attachment' ? e.attachment : null
		const out = hook?.stdout ? parse(hook.stdout) : null
		if (!out) continue
		const said = out.hookSpecificOutput
		if (hook.command?.includes('guard.mjs') && said?.permissionDecision) {
			const key = `${said.permissionDecision}: ${said.permissionDecisionReason}`
			s.guard[key] = (s.guard[key] ?? 0) + 1
		}
		if (hook.hookEvent !== 'Stop') continue
		if (out.reason?.startsWith('Not done: checks are red')) s.red++
		if (out.systemMessage?.startsWith('Checks are still RED')) s.gaveUp++
		if (out.reason?.startsWith('The context holds')) s.handoffs++
	}
	for (const { model, usage: u } of answers.values()) {
		s.models[model] ??= { answers: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }
		const m = s.models[model]
		m.answers++
		m.input += u.input_tokens ?? 0
		m.cacheRead += u.cache_read_input_tokens ?? 0
		m.cacheWrite += u.cache_creation_input_tokens ?? 0
		m.output += u.output_tokens ?? 0
	}
	return s
}

if (import.meta.filename === process.argv[1]) {
	const event = JSON.parse(readFileSync(0, 'utf8'))
	// exam and orchestrator runs are measured by their own journal
	if (process.env.HARNESS_RUN || !/^[\w-]+$/.test(event.session_id)) process.exit(0)
	const dir = join(process.env.CLAUDE_PROJECT_DIR ?? event.cwd, '.harness', 'sessions')
	mkdirSync(dir, { recursive: true })
	const lines = readFileSync(event.transcript_path, 'utf8').split('\n')
	writeFileSync(join(dir, `${event.session_id}.json`), JSON.stringify(summary(lines), null, '\t'))
}
